begin;

-- 流程修订只属于完整流程。关注、简历关联、列表摘要和更新时间都不能代替它。
alter table public.company add column workflow_revision bigint not null default 0;
grant select (workflow_revision) on public.company to authenticated;
revoke update (status, stage_details, interview_sub_stages, activities,
  next_action, next_action_date, workflow_revision) on public.company
  from public, anon, authenticated;

-- 旧转换和恢复函数仍负责原来的投递、恢复和阶段规则，但必须在修订检查之后调用。
revoke all on function public.transition_tracker_process(uuid,jsonb),
  public.reopen_tracker_process(uuid,uuid,text,date,text)
  from public, anon, authenticated, service_role;
alter function public.transition_tracker_process(uuid,jsonb) set schema private;
alter function public.reopen_tracker_process(uuid,uuid,text,date,text) set schema private;

-- 与投递事务保持公司、岗位的锁顺序。两次读取间改绑公司时不跨到新公司继续写。
create function private.lock_tracker_workflow(p_job_id uuid) returns public.company
language plpgsql security invoker set search_path = '' as $$
declare
  actor uuid := auth.uid();
  company_id uuid;
  job public.company%rowtype;
begin
  select c.id into company_id
  from public.tracker_companies c
  join public.company j on j.tracker_company_id = c.id
  where j.id = p_job_id and j.user_id = actor and c.user_id = actor
  for update of c;
  if not found then
    raise exception 'job_not_found' using errcode = '42501';
  end if;

  select * into job from public.company
  where id = p_job_id and user_id = actor for update;
  if not found then
    raise exception 'job_not_found' using errcode = '42501';
  end if;
  if company_id is distinct from job.tracker_company_id then
    raise exception 'workflow_revision_conflict' using errcode = 'PS409';
  end if;

  return job;
end;
$$;
revoke all on function private.lock_tracker_workflow(uuid)
  from public, anon, authenticated, service_role;

-- 终态之间切换或恢复时，先使用已保存的来源。只有早期记录缺少来源时，
-- 才依次利用唯一的结束节点、当时的活动和唯一在办节点，与流程模型一致。
create function private.tracker_stage_source(p_status text, p_stages jsonb, p_activities jsonb) returns text
language plpgsql immutable security invoker set search_path = '' as $$
declare
  stages constant text[] := array['saved','applied','assessment','screen','written','interview'];
  labels constant text[] := array['已保存','已投递','测评中','筛选中','笔试中','面试中'];
  terminal jsonb;
  event jsonb;
  source text;
begin
  if p_status = any(stages) then return p_status; end if;
  select d into terminal from jsonb_array_elements(p_stages) d
  where d ->> 'stage' = p_status limit 1;
  if terminal ? 'source_stage' then return terminal ->> 'source_stage'; end if;

  if p_status = 'rejected' then
    select case when count(*) = 1 then min(d ->> 'stage') end into source
    from jsonb_array_elements(p_stages) d
    where d ->> 'stage' = any(stages) and d ->> 'status' = '已拒绝';
    if source is not null then return source; end if;
  end if;

  for event in select item from jsonb_array_elements(p_activities)
    with ordinality e(item, ord) order by ord desc
  loop
    if p_status = 'rejected' and event ->> 'type' = 'workflow_resume'
       and event #>> '{resume_details,target}' = any(stages) then
      return event #>> '{resume_details,target}';
    end if;
    continue when event ->> 'type' is distinct from 'status_change';
    if event ?| array['from_stage','to_stage'] then
      if p_status = 'offer' and event ->> 'to_stage' is distinct from 'offer' then return null; end if;
      if event ->> 'to_stage' = any(stages) then return event ->> 'to_stage'; end if;
      if event ->> 'from_stage' = any(stages) then return event ->> 'from_stage'; end if;
    elsif p_status = 'offer' then
      if right(event ->> 'label', 5) = '「已录用」' then
        select stages[i] into source from generate_series(1,6) i
        where event ->> 'note' = '录用于：' || labels[i];
      end if;
    else
      select stages[i] into source from generate_series(1,6) i
      where event ->> 'note' in ('结束于：' || labels[i], '录用于：' || labels[i])
         or right(event ->> 'label', length(labels[i]) + 2) = '「' || labels[i] || '」'
      order by i limit 1;
    end if;
    if source is not null or p_status = 'offer' then return source; end if;
  end loop;

  select case when count(*) = 1 then min(d ->> 'stage') end into source
  from jsonb_array_elements(p_stages) d
  where d ->> 'stage' = any(stages) and d ->> 'status' = '进行中' and p_status = 'rejected';
  return source;
end;
$$;
revoke all on function private.tracker_stage_source(text,jsonb,jsonb)
  from public, anon, authenticated, service_role;

grant execute on function private.tracker_stage_source(text,jsonb,jsonb) to authenticated;

-- 统一在 enforce_tracker_process 补齐真实投递日期之后取修订。投递自动推进也走此处，
-- 因此来自投递事务的旧格式事件会在同一事务获得数据库锁内的真实前后态。
create function private.stamp_tracker_workflow() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  last_event jsonb;
  source text;
begin
  if new.status is distinct from old.status then
    last_event := new.activities -> -1;
    if jsonb_array_length(new.activities) <> jsonb_array_length(old.activities) + 1
       or new.activities - (-1) is distinct from old.activities
       or nullif(last_event ->> 'id', '') is null
       or exists (
         select 1 from jsonb_array_elements(old.activities) e
         where e ->> 'id' = last_event ->> 'id'
       ) then
      raise exception 'invalid_transition' using errcode = '22023';
    end if;

    if last_event ->> 'type' = 'status_change' then
      if new.status in ('offer', 'rejected') then
        source := private.tracker_stage_source(old.status, old.stage_details, old.activities);
        if (select count(*) from jsonb_array_elements(new.stage_details) d
            where d ->> 'stage' = new.status) <> 1 then
          raise exception 'invalid_transition' using errcode = '22023';
        end if;
        select jsonb_agg(case when d ->> 'stage' = new.status
          then d || jsonb_build_object('source_stage', source) else d end order by ord)
        into new.stage_details from jsonb_array_elements(new.stage_details) with ordinality e(d, ord);
      end if;
      new.activities := jsonb_set(new.activities, '{-1}', last_event ||
        jsonb_build_object('from_stage', old.status, 'to_stage', new.status));
    elsif last_event ->> 'type' is distinct from 'workflow_resume'
      or old.status <> 'rejected'
      or last_event #>> '{resume_details,target}' is distinct from new.status then
      raise exception 'invalid_transition' using errcode = '22023';
    else
      new.activities := jsonb_set(new.activities, '{-1,resume_details,source_stage}',
        coalesce(to_jsonb(private.tracker_stage_source(old.status, old.stage_details, old.activities)), 'null'::jsonb));
    end if;
  end if;

  if row(new.status, new.stage_details, new.interview_sub_stages, new.activities,
         new.next_action, new.next_action_date)
    is distinct from
     row(old.status, old.stage_details, old.interview_sub_stages, old.activities,
         old.next_action, old.next_action_date) then
    new.workflow_revision := old.workflow_revision + 1;
  else
    new.workflow_revision := old.workflow_revision;
  end if;

  return new;
end;
$$;
revoke all on function private.stamp_tracker_workflow()
  from public, anon, authenticated, service_role;

create trigger stamp_tracker_workflow before update of
  status, stage_details, interview_sub_stages, activities, next_action, next_action_date,
  tracker_company_id, referred_from_job_id, workflow_revision
  on public.company for each row execute function private.stamp_tracker_workflow();

-- 只有 note 可编辑。保留其他记录的顺序和完整内容，包括旧客户端产生的未知类型。
create function private.tracker_protected_events(events jsonb) returns jsonb
language sql immutable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(item order by ord), '[]'::jsonb)
  from jsonb_array_elements(events) with ordinality e(item, ord)
  where item ->> 'type' is distinct from 'note';
$$;
revoke all on function private.tracker_protected_events(jsonb)
  from public, anon, authenticated, service_role;

-- 编辑阶段只接受备注和日期。旧岗位可能缺少某个节点，允许补齐内容，
-- 但不能通过该入口改写阶段状态、结束来源，或删掉客户端没有展示的旧节点。
create function private.merge_tracker_stage_content(saved jsonb, edits jsonb)
returns jsonb language plpgsql immutable security invoker set search_path = '' as $$
declare
  merged jsonb;
begin
  if exists (
    select 1 from jsonb_array_elements(edits) d
    group by d ->> 'stage' having count(*) > 1 or d ->> 'stage' is null
       or d ->> 'stage' not in ('saved','applied','assessment','screen','written','interview','offer','rejected')
  ) then
    raise exception 'invalid_transition' using errcode = '22023';
  end if;

  select coalesce(jsonb_agg(
    case when change.item is null then previous.item
         else coalesce(previous.item, jsonb_build_object(
                'stage', change.item ->> 'stage', 'status', '待处理'
              )) || jsonb_build_object(
                'notes', coalesce(change.item ->> 'notes', previous.item ->> 'notes', ''),
                'start_date', coalesce(change.item -> 'start_date', previous.item -> 'start_date')
              )
    end order by previous.ord nulls last, change.ord
  ), '[]'::jsonb) into merged
  from jsonb_array_elements(saved) with ordinality previous(item, ord)
  full join jsonb_array_elements(edits) with ordinality change(item, ord)
    on previous.item ->> 'stage' = change.item ->> 'stage';

  return merged;
end;
$$;
revoke all on function private.merge_tracker_stage_content(jsonb,jsonb)
  from public, anon, authenticated, service_role;

create function public.write_tracker_workflow(
  p_job_id uuid, p_expected_revision bigint, p_patch jsonb
) returns public.company language plpgsql security definer set search_path = '' as $$
declare
  job public.company%rowtype;
  events jsonb := p_patch -> 'activities';
  transition jsonb;
begin
  if jsonb_typeof(p_patch) is distinct from 'object' or p_patch = '{}'
     or p_patch - array['status','stage_details','interview_sub_stages','activities',
                        'next_action','next_action_date','boardPlacement'] <> '{}'
     or (p_patch ? 'boardPlacement' and not (p_patch ? 'status'))
     or (p_patch ? 'stage_details' and jsonb_typeof(p_patch -> 'stage_details') <> 'array')
     or (p_patch ? 'interview_sub_stages' and jsonb_typeof(p_patch -> 'interview_sub_stages') <> 'array')
     or (events is not null and jsonb_typeof(events) <> 'array') then
    raise exception 'invalid_transition' using errcode = '22023';
  end if;

  job := private.lock_tracker_workflow(p_job_id);
  if p_expected_revision is distinct from job.workflow_revision then
    raise exception 'workflow_revision_conflict' using errcode = 'PS409';
  end if;

  if p_patch ? 'status' then
    transition := events -> -1;
    if job.status is not distinct from p_patch ->> 'status'
       or transition ->> 'type' is distinct from 'status_change'
       or transition ->> 'from_stage' is distinct from job.status
       or transition ->> 'to_stage' is distinct from p_patch ->> 'status'
       or transition ? 'resume_details' then
      raise exception 'invalid_transition' using errcode = '22023';
    end if;

    return private.transition_tracker_process(p_job_id, p_patch);
  end if;

  if events is not null and events is distinct from job.activities then
    if private.tracker_protected_events(events) is distinct from
       private.tracker_protected_events(job.activities)
       or exists (
         select 1 from jsonb_array_elements(events) e
         where e ->> 'type' = 'note' and (
           nullif(e ->> 'id', '') is null or nullif(btrim(e ->> 'label'), '') is null
           or e ?| array['from_stage','to_stage','resume_details']
         )
       )
       or exists (
         select 1 from jsonb_array_elements(events) e
         group by e ->> 'id' having count(*) > 1
       ) then
      raise exception 'invalid_activity_edit' using errcode = '22023';
    end if;
  end if;

  update public.company set
    stage_details = case when p_patch ? 'stage_details'
      then private.merge_tracker_stage_content(stage_details, p_patch -> 'stage_details')
      else stage_details end,
    interview_sub_stages = coalesce(p_patch -> 'interview_sub_stages', interview_sub_stages),
    activities = coalesce(events, activities),
    next_action = case when p_patch ? 'next_action' then p_patch ->> 'next_action' else next_action end,
    next_action_date = case when p_patch ? 'next_action_date'
      then (p_patch ->> 'next_action_date')::date else next_action_date end
  where id = job.id and user_id = job.user_id returning * into strict job;

  return job;
end;
$$;

create function public.reopen_tracker_process(
  p_job_id uuid, p_event_id uuid, p_target text, p_date date, p_reason text,
  p_expected_revision bigint, p_expected_archived boolean
) returns public.company language plpgsql security definer set search_path = '' as $$
declare
  job public.company%rowtype;
  prior jsonb;
begin
  job := private.lock_tracker_workflow(p_job_id);

  -- 响应丢失后重试已提交的恢复命令只读回现状；同号改意图不能冒充成功。
  select e into prior from jsonb_array_elements(job.activities) e
  where e ->> 'id' = p_event_id::text;
  if found then
    if prior ->> 'type' = 'workflow_resume'
      and prior #>> '{resume_details,target}' = p_target
      and prior #>> '{resume_details,date}' = p_date::text
      and coalesce(prior ->> 'note', '') = coalesce(p_reason, '') then
      return job;
    end if;
    raise exception 'workflow_revision_conflict' using errcode = 'PS409';
  end if;

  if p_expected_revision is distinct from job.workflow_revision
     or p_expected_archived is distinct from coalesce(job.archived, false) then
    raise exception 'workflow_revision_conflict' using errcode = 'PS409';
  end if;

  return private.reopen_tracker_process(p_job_id, p_event_id, p_target, p_date, p_reason);
end;
$$;

revoke all on function public.write_tracker_workflow(uuid,bigint,jsonb),
  public.reopen_tracker_process(uuid,uuid,text,date,text,bigint,boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.write_tracker_workflow(uuid,bigint,jsonb),
  public.reopen_tracker_process(uuid,uuid,text,date,text,bigint,boolean) to authenticated;

-- 既有看板的跨列移动和恢复也须经修订校验，缺少原修订时拒绝新写入。
create or replace function public.move_tracker_job(
  p_job_id uuid, p_target text, p_placement jsonb, p_patch jsonb default null
) returns public.company language plpgsql security definer set search_path = '' as $$
declare
  v_row public.company%rowtype;
  v_rank text;
begin
  if p_target is distinct from p_placement->>'source' then
    if p_patch->>'status' is distinct from p_target or p_target is null then
      raise exception 'invalid_board_placement' using errcode = '22023';
    end if;
    return public.write_tracker_workflow(p_job_id, (p_placement->>'expectedWorkflowRevision')::bigint,
      p_patch || jsonb_build_object('boardPlacement', p_placement));
  end if;

  if p_patch is not null then
    raise exception 'invalid_board_placement' using errcode = '22023';
  end if;
  select * into v_row from public.company where id=p_job_id and user_id=auth.uid() for update;
  if not found then raise exception 'job_not_found' using errcode='42501'; end if;
  v_rank := private.tracker_board_rank(v_row, p_target, p_placement);
  if v_row.board_rank <> v_rank then
    update public.company set board_rank=v_rank where id=p_job_id returning * into v_row;
  end if;
  return v_row;
end;
$$;

create or replace function public.reopen_tracker_job_at(
  p_job_id uuid, p_event_id uuid, p_target text, p_date date, p_reason text, p_placement jsonb
) returns public.company language plpgsql security definer set search_path = '' as $$
declare
  original public.company%rowtype;
  saved public.company%rowtype;
  next_rank text;
begin
  perform 1 from public.tracker_companies where id = (
    select tracker_company_id from public.company where id = p_job_id and user_id = auth.uid()
  ) for update;
  select * into original from public.company
    where id = p_job_id and user_id = auth.uid() for update;
  if not found then raise exception 'job_not_found' using errcode = '42501'; end if;

  saved := public.reopen_tracker_process(
    p_job_id, p_event_id, p_target, p_date, p_reason,
    (p_placement->>'expectedWorkflowRevision')::bigint,
    (p_placement->>'expectedArchived')::boolean
  );
  if exists (select 1 from jsonb_array_elements(original.activities) a
    where a->>'id' = p_event_id::text and a->>'type' = 'workflow_resume') then
    return saved;
  end if;

  original.archived := saved.archived;
  next_rank := private.tracker_board_rank(original, p_target, p_placement);
  if saved.board_rank is distinct from next_rank then
    update public.company set board_rank = next_rank where id = p_job_id returning * into saved;
  end if;
  return saved;
end;
$$;

-- 拖动卡片取的是当时所见的修订。加载详情时两者不符就必须重新选择。
create or replace view public.tracker_job_cards with (security_invoker = true) as
select j.id, j.user_id, j.created_at, j.updated_at, j.company, j.company_logo,
  j.tracker_company_id, j.recruitment_batch, j.referred_from_job_id, j.position,
  j.location, j.salary, j.job_url, j.resume_id, j.status, coalesce(j.archived, false) as archived,
  j.next_action, j.next_action_date, j.focused_at,
  facts.has_primary as has_submission, facts.unresolved as unresolved_submissions,
  j.board_rank, j.workflow_revision
from public.company j
cross join lateral (
  select coalesce(bool_or(s.is_primary), false) as has_primary,
    count(*) > 0 and not bool_or(s.is_primary) as unresolved
  from public.job_submissions s where s.job_id = j.id and s.user_id = j.user_id
) facts;

-- 先读取状态、阶段证据和新事件。旧版文案解析仅接收缺少结构化前后态的历史记录，
-- 不把新事件的展示文字或笔记混入统计。保留原本对旧结束来源的兼容逻辑。
create or replace function private.tracker_has_response(p_status text, p_stages jsonb, p_activities jsonb)
returns boolean language plpgsql immutable security invoker set search_path = '' as $$
declare
  response_stages constant text[] := array['assessment','screen','written','interview','offer'];
  events jsonb := coalesce(nullif(p_activities, 'null'), '[]');
  details jsonb := coalesce(nullif(p_stages, 'null'), '[]');
  labels constant text[] := array['测评中','筛选中','笔试中','面试中','已录用'];
begin
  if p_status = any(response_stages) then return true; end if;

  if exists (
    select 1 from jsonb_array_elements(details) d
    where d ->> 'stage' = any(response_stages) and
      (d ->> 'status' in ('已完成','进行中') or nullif(d ->> 'start_date', '') is not null)
  ) then return true; end if;

  if exists (
    select 1 from jsonb_array_elements(events) e
    where (e ->> 'type' = 'status_change' and (
      e ->> 'from_stage' = any(response_stages) or e ->> 'to_stage' = any(response_stages)
    )) or (e ->> 'type' = 'workflow_resume' and (
      e #>> '{resume_details,target}' = any(response_stages)
      or e #>> '{resume_details,source_stage}' = any(response_stages)
    ))
  ) then return true; end if;

  if exists (
    select 1 from jsonb_array_elements(events) e cross join unnest(labels) l
    where e ->> 'type' = 'status_change' and not e ?| array['from_stage','to_stage']
      and (e ->> 'label' in ('推进到「'||l||'」','回退到「'||l||'」')
        or e ->> 'note' in ('结束于：'||l,'录用于：'||l))
  ) then return true; end if;

  return p_status = 'rejected' and coalesce(
    private.tracker_stage_source(p_status, details, events) = any(response_stages), false
  );
end;
$$;

revoke all on function private.tracker_has_response(text,jsonb,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function private.tracker_has_response(text,jsonb,jsonb) to authenticated;

-- 保持原签名、权限和更正回执语义。首次投递与自动推进必须共用用户看见的流程修订。
create or replace function public.save_job_submission_material(
  p_user_id uuid, p_id uuid, p_job_id uuid, p_input jsonb,
  p_material jsonb, p_supplement boolean default false, p_replace boolean default false, p_reason text default ''
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_job public.company%rowtype;
  v_row public.job_submissions%rowtype;
  v_source jsonb;
  v_binding jsonb;
  v_definition jsonb;
  v_manifest jsonb;
  v_kind text := p_material ->> 'kind';
  v_resume uuid := (p_material ->> 'resumeId')::uuid;
  v_version bigint := (p_material ->> 'versionId')::bigint;
  v_projection_date date;
  v_stages jsonb;
  v_existing uuid;
  v_operation uuid;
  v_command bytea;
  v_receipt public.job_submission_correction_receipts%rowtype;
  v_source_updated_at timestamptz;
  v_changed boolean;
  v_expected_revision jsonb := p_input -> 'expectedWorkflowRevision';
begin
  -- 修订是首次执行的前置条件，不改变同号重试的内容身份和历史请求格式。
  if not p_supplement then p_input := p_input - 'expectedWorkflowRevision'; end if;
  if p_user_id is null or p_id is null or p_job_id is null
    or p_supplement is null or p_replace is null
    or jsonb_typeof(p_input) is distinct from 'object'
    or jsonb_typeof(p_material) is distinct from 'object' or v_kind is null
    or v_kind not in ('pending','platform','file')
    or (v_kind = 'platform' and v_resume is null)
    or (v_kind <> 'platform' and (v_resume is not null or v_version is not null))
    or (p_replace and not p_supplement)
    or (p_supplement and (not p_replace or v_kind = 'pending'
      or p_reason is null or length(trim(p_reason)) = 0 or length(p_reason) > 1000)) then
    raise exception 'invalid_submission' using errcode = '22023';
  end if;
  -- 保持原有锁顺序，同一投递的并发更正等待前一个事务提交后再核对回执。
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text, 718));
  perform 1 from public.tracker_companies where id=(select tracker_company_id from public.company where id=p_job_id and user_id=p_user_id) for update;
  select * into v_job from public.company where id = p_job_id and user_id = p_user_id for update;
  if not found then raise exception 'job_not_found' using errcode = '42501'; end if;
  select * into v_row from public.job_submissions where id = p_id for update;
  if found then
    if v_row.user_id <> p_user_id or v_row.job_id <> p_job_id then
      raise exception 'submission_not_found' using errcode = '42501';
    end if;
    if not v_row.is_primary then raise exception 'submission_needs_resolution' using errcode='23505'; end if;
    if not p_supplement then
      if v_row.request_payload is distinct from jsonb_build_object('input',p_input,'material',p_material - 'path') then
        raise exception 'request_conflict' using errcode = '23505';
      end if;
      return public.submission_public_summary(v_row);
    end if;
    if v_row.material_kind = 'pending' then
      raise exception 'material_original_missing' using errcode = '22023';
    end if;

    v_operation := (p_input ->> 'operationId')::uuid;
    if v_operation is null or v_operation = p_id or not (p_input ? 'expectedSupplementedAt') then
      raise exception 'invalid_correction_operation' using errcode = '22023';
    end if;

    -- 重传同一文件会分配新路径，命令只比较经过校验的文件属性和内容摘要。
    v_command := sha256(convert_to(jsonb_build_array(
      p_job_id, p_id, p_input - 'operationId', p_material - 'path', p_reason
    )::text, 'UTF8'));

    select * into v_receipt from public.job_submission_correction_receipts
    where user_id = p_user_id and operation_id = v_operation;
    if found then
      if v_receipt.submission_id <> p_id or v_receipt.command_digest <> v_command then
        raise exception 'correction_operation_conflict' using errcode = '23505';
      end if;
      if v_receipt.result_supplemented_at is distinct from v_row.supplemented_at then
        raise exception 'material_correction_superseded' using errcode = '23505';
      end if;
      return public.submission_public_summary(v_row)
        || jsonb_build_object('correctionOperationId', v_operation);
    end if;

    if v_row.supplemented_at is distinct from (p_input ->> 'expectedSupplementedAt')::timestamptz then
      raise exception 'material_correction_stale' using errcode = '23505';
    end if;
  elsif p_supplement then
    raise exception 'submission_not_found' using errcode = '42501';
  elsif exists(select 1 from public.job_submissions where job_id=p_job_id) then
    select id into v_existing from public.job_submissions where job_id=p_job_id and is_primary;
    if found then
      raise exception 'submission_already_recorded' using errcode='23505',detail=v_existing::text;
    end if;
    raise exception 'submission_needs_resolution' using errcode='23505';
  end if;

  -- 到这里已在公司和岗位锁内核对过同号回执。原件更正有自己的条件。
  if not p_supplement and v_expected_revision is distinct from to_jsonb(v_job.workflow_revision) then
    raise exception 'workflow_revision_conflict' using errcode = 'PS409';
  end if;

  if v_kind = 'platform' then
    if v_version is null then
      select to_jsonb(r), r.updated_at into v_source, v_source_updated_at
      from public.resume_config r
      where r.resume_id = v_resume and r.user_id = p_user_id for share;
      if p_supplement and found and (
        v_source_updated_at is null
        or v_source_updated_at is distinct from (p_input ->> 'sourceUpdatedAt')::timestamptz
      ) then
        raise exception 'material_source_changed' using errcode = '23505';
      end if;
      v_projection_date := (clock_timestamp() at time zone 'UTC')::date;
    else
      select r.snapshot, r.projection_reference_date into v_source, v_projection_date from public.resume_config_versions r
      join public.resume_config c on c.resume_id = r.resume_id
      where r.id = v_version and r.resume_id = v_resume and r.status = 'frozen'
        and r.user_id = p_user_id and c.user_id = p_user_id for share of r,c;
    end if;
    if v_source is null then raise exception 'resume_not_found' using errcode = '42501'; end if;
    if v_projection_date is null then raise exception 'projection_date_missing' using errcode = '22023'; end if;
    v_binding := coalesce(v_source -> 'templateBinding',v_source -> 'template_binding');
    if v_binding ->> 'source' is distinct from 'official' then
      raise exception 'template_missing' using errcode = '22023';
    end if;
    select content::jsonb into v_definition from public.official_resume_template_versions
    where template_id = v_binding ->> 'templateId' and version = (v_binding ->> 'templateVersion')::integer and published_at is not null;
    if v_definition is null then raise exception 'template_missing' using errcode = '22023'; end if;
    v_manifest := jsonb_build_object('schemaVersion',3,'templateId',v_binding ->> 'templateId','templateVersion',(v_binding ->> 'templateVersion')::integer,'definition',v_definition,'assets',v_definition -> 'assets');
    -- Preserve all body, visibility and appearance fields, without account data.
    select jsonb_object_agg(key,value) into v_source from jsonb_each(v_source)
    where key = any(array['basics','job_intent','application_info','edu_background','work_experience','internship_experience','campus_experience','project_experience','skill_specialty','honors_certificates','self_evaluation','hobbies','order','visibility','type','template_binding','templateBinding','spacing','font','theme']);
  elsif v_kind = 'file' then
    if p_material ->> 'path' not like p_user_id::text || '/' || p_id::text || '/%'
      or not exists (select 1 from storage.objects where bucket_id = 'job-submission-materials' and name = p_material ->> 'path') then
      raise exception 'file_missing' using errcode = '22023';
    end if;
  end if;

  if p_supplement then
    -- 相同简历 ID 的当前稿可能已经改过。忽略保存时间、显示名称、重新上传路径
    -- 和跨日重算的参考日期，只比较实际来源、留档内容及其模板。
    v_changed := v_row.material_kind <> v_kind or case v_kind
      when 'platform' then
        v_row.resume_id is distinct from v_resume
        or v_row.version_id is distinct from v_version
        or v_row.snapshot is distinct from v_source
        or v_row.template_manifest is distinct from v_manifest
      when 'file' then
        v_row.material_payload is distinct from (p_material - 'path')
    end;

    if v_changed then
      insert into public.job_submission_revisions(user_id,submission_id,reason,before_snapshot)
      values(p_user_id,p_id,p_reason,to_jsonb(v_row));
      update public.job_submissions set
        material_kind = v_kind, resume_id = v_resume, version_id = v_version,
        projection_reference_date = v_projection_date,
        snapshot = v_source, template_manifest = v_manifest,
        file_path = p_material ->> 'path', file_name = p_material ->> 'name',
        file_mime = p_material ->> 'mime', file_size = (p_material ->> 'size')::integer,
        file_hash = p_material ->> 'hash', material_payload = p_material - 'path',
        supplemented_at = clock_timestamp()
      where id = p_id returning * into v_row;
    end if;

    insert into public.job_submission_correction_receipts(
      user_id, operation_id, submission_id, command_digest, result_supplemented_at
    ) values (p_user_id, v_operation, p_id, v_command, v_row.supplemented_at)
    on conflict (user_id, operation_id) do nothing;
    if not found then
      raise exception 'correction_operation_conflict' using errcode = '23505';
    end if;

    return public.submission_public_summary(v_row)
      || jsonb_build_object('correctionOperationId', v_operation);
  else
    insert into public.job_submissions(is_primary,id,user_id,job_id,submitted_on,channel,note,jd_text,jd_updated_at,material_kind,resume_id,version_id,projection_reference_date,snapshot,template_manifest,file_path,file_name,file_mime,file_size,file_hash,request_payload,material_payload)
    values(true,p_id,p_user_id,p_job_id,(p_input ->> 'submittedOn')::date,p_input ->> 'channel',p_input ->> 'note',v_job.jd_text,v_job.jd_updated_at,v_kind,v_resume,v_version,v_projection_date,v_source,v_manifest,p_material ->> 'path',p_material ->> 'name',p_material ->> 'mime',(p_material ->> 'size')::integer,p_material ->> 'hash',jsonb_build_object('input',p_input,'material',p_material - 'path'),p_material - 'path')
    returning * into v_row;
    if v_job.status = 'saved' then
      select jsonb_agg(
        coalesce((select d from jsonb_array_elements(coalesce(v_job.stage_details,'[]'::jsonb)) d where d ->> 'stage' = s.stage limit 1),jsonb_build_object('stage',s.stage,'start_date',null,'notes',''))
        || jsonb_build_object('status',case when s.stage = 'applied' then '进行中' when s.stage = 'saved' then '已完成' else '待处理' end)
        || case when s.stage = 'applied' then jsonb_build_object('start_date',coalesce((select d ->> 'start_date' from jsonb_array_elements(coalesce(v_job.stage_details,'[]'::jsonb)) d where d ->> 'stage' = 'applied' limit 1),p_input ->> 'submittedOn')) else '{}'::jsonb end
        order by s.ord) into v_stages
      from unnest(array['saved','applied','assessment','screen','written','interview','offer']) with ordinality s(stage,ord);
      -- 已结束节点的备注和历史轮次都不随首次投递重置。
      v_stages := v_stages || coalesce((
        select jsonb_agg(d order by ord)
        from jsonb_array_elements(v_job.stage_details) with ordinality e(d, ord)
        where d ->> 'stage' = 'rejected'
      ), '[]'::jsonb);
      update public.company set status = 'applied',stage_details = v_stages,
        interview_sub_stages = coalesce((select jsonb_agg(
          case when d -> 'is_history' = 'true'::jsonb then d
            else d || '{"status":"待处理"}'::jsonb end order by (d ->> 'order')::numeric) from jsonb_array_elements(coalesce(v_job.interview_sub_stages,'[]'::jsonb)) d),'[]'::jsonb),
        activities = coalesce(v_job.activities,'[]'::jsonb) || jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'type','status_change','from_stage',v_job.status,'to_stage','applied','label','推进到「已投递」','at',clock_timestamp())),updated_at = clock_timestamp()
      where id = p_job_id;
    else
      update public.company set stage_details=stage_details where id=p_job_id;
    end if;
  end if;
  return public.submission_public_summary(v_row);
end;
$$;

commit;
