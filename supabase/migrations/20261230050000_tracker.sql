begin;
-- release: maintenance

-- 普通编辑只锁当前岗位。只有进入受限制的活跃流程才需要检查同公司岗位。
create or replace function private.lock_tracker_workflow(p_job_id uuid) returns public.company
language plpgsql security invoker set search_path = '' as $$
declare job public.company;
begin
  select * into job from public.company where id=p_job_id and user_id=auth.uid() for update;
  if not found then raise exception 'job_not_found' using errcode='42501'; end if;
  return job;
end;
$$;

drop trigger stamp_tracker_workflow on public.company;
create or replace function private.stamp_tracker_workflow() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  new.workflow_revision := old.workflow_revision + 1;
  return new;
end;
$$;
create trigger stamp_tracker_workflow before update of
  status,stage_details,interview_sub_stages,activities,next_action,next_action_date
  on public.company for each row execute function private.stamp_tracker_workflow();

drop trigger enforce_tracker_process on public.company;

create or replace function public.enforce_tracker_process() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  parent public.tracker_companies;
begin
  if tg_op='UPDATE' and new.status is not distinct from old.status and new.tracker_company_id=old.tracker_company_id
     and new.referred_from_job_id is not distinct from old.referred_from_job_id then
    return new;
  end if;
  select * into parent from public.tracker_companies
    where id=new.tracker_company_id and user_id=new.user_id;
  if not found then raise exception 'company_not_found' using errcode='42501'; end if;
  new.company := parent.name;
  new.company_logo := parent.logo;
  if parent.process_policy='single_active' and new.status in ('applied','assessment','screen','written','interview') then
    perform public.assert_tracker_company_capacity(parent.id,new.id);
  end if;
  if new.referred_from_job_id is not null and not exists (
    select from public.company where id=new.referred_from_job_id and user_id=new.user_id
      and tracker_company_id=parent.id and id<>new.id
  ) then raise exception 'invalid_referral' using errcode='22023'; end if;
  if new.status='applied' and (tg_op='INSERT' or new.status is distinct from old.status) and not exists (
    select from public.job_submissions where job_id=new.id and is_primary
  ) then raise exception 'submission_required' using errcode='P0001'; end if;
  return new;
end;
$$;
create trigger enforce_tracker_process before insert or update of
  status,tracker_company_id,referred_from_job_id
  on public.company for each row execute function public.enforce_tracker_process();

-- 拖动仅切换阶段，读取时仍按原有 board_rank、id 排序。
drop function public.move_tracker_job(uuid,text,jsonb,jsonb),
  public.reopen_tracker_job_at(uuid,uuid,text,date,text,jsonb),
  public.save_board_job_submission(uuid,uuid,uuid,jsonb,jsonb,jsonb);

-- 新岗位排到列首。同一排序值由分页游标中的 id 区分，切阶段不必锁整列。
drop trigger seed_tracker_board_rank on public.company;
create or replace function private.seed_tracker_board_rank() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  select trim_scale(j.board_rank::numeric + 1024)::text
    into new.board_rank from public.company j where j.user_id=new.user_id
      and j.archived=new.archived and j.status=new.status
    order by j.board_rank desc, j.id desc limit 1;
  if not found then new.board_rank := '5000000000000000'; end if;
  return new;
end;
$$;
create trigger seed_tracker_board_rank before insert on public.company
for each row execute function private.seed_tracker_board_rank();

-- 看板、详情页共用一次修订检查。活动与阶段已由调用方在同一个版本上编辑。
create or replace function public.write_tracker_workflow(
  p_job_id uuid, p_expected_revision bigint, p_patch jsonb
) returns public.company language plpgsql security definer set search_path = '' as $$
declare
  job public.company;
  target text := p_patch->>'status';
begin
  if jsonb_typeof(p_patch) is distinct from 'object' or p_patch='{}'
     or p_patch - array['status','stage_details','interview_sub_stages','activities',
                        'next_action','next_action_date'] <> '{}'
     or (p_patch ? 'status' and (target is null or not (p_patch ?& array['stage_details','interview_sub_stages','activities'])))
     or (p_patch ? 'stage_details' and jsonb_typeof(p_patch->'stage_details') <> 'array')
     or (p_patch ? 'interview_sub_stages' and jsonb_typeof(p_patch->'interview_sub_stages') <> 'array')
     or (p_patch ? 'activities' and jsonb_typeof(p_patch->'activities') <> 'array') then
    raise exception 'invalid_transition' using errcode='22023';
  end if;
  job := private.lock_tracker_workflow(p_job_id);
  if job.workflow_revision is distinct from p_expected_revision then
    raise exception 'workflow_revision_conflict' using errcode='PS409';
  end if;
  if job.status='rejected' and target in ('applied','assessment','screen','written','interview') then
    raise exception 'reopen_required' using errcode='P0001';
  end if;
  job := jsonb_populate_record(job,p_patch);
  update public.company set status=job.status, stage_details=job.stage_details,
    interview_sub_stages=job.interview_sub_stages, activities=job.activities,
    next_action=job.next_action, next_action_date=job.next_action_date
    where id=p_job_id returning * into strict job;
  return job;
end;
$$;
drop function private.transition_tracker_process(uuid,jsonb), private.tracker_board_rank(public.company,text,jsonb),
  private.tracker_protected_events(jsonb), private.merge_tracker_stage_content(jsonb,jsonb);

-- 投递日期只在首次投递或更正日期时同步。
create function public.tracker_submission_date(stages jsonb, submitted date, current_status text) returns jsonb
language sql stable security invoker set search_path='' as $$
  select coalesce(
    (select jsonb_set(stages,array[(ord-1)::text,'start_date'],coalesce(to_jsonb(submitted),'null'))
       from jsonb_array_elements(stages) with ordinality e(d,ord)
       where d->>'stage'='applied' limit 1),
    coalesce(stages,'[]') || jsonb_build_array(jsonb_build_object(
      'stage','applied','start_date',submitted,'notes','',
      'status',case when current_status='applied' then '进行中' else '已完成' end
    ))
  );
$$;
revoke all on function public.tracker_submission_date(jsonb,date,text) from public, anon, authenticated;
grant execute on function public.tracker_submission_date(jsonb,date,text) to service_role;

-- 仅替换原有长事务中的日期同步和旧客户端字段，保留来源校验与材料回执。
do $migration$
declare body text;
begin
  body := pg_get_functiondef('public.save_job_submission_material(uuid,uuid,uuid,jsonb,jsonb,boolean,boolean,text)'::regprocedure);
  body := regexp_replace(body, '  -- 仅旧页面还检查操作号。.*?  end if;', '');
  body := regexp_replace(body, '    perform 1 from public.tracker_companies where id=.*?for update;', '');
  body := regexp_replace(body, '        -- 待旧页面退出后可清空 label[^\n]*', '');
  body := replace(body, '推进到「已投递」','');
  body := replace(body, 'stage_details = v_stages,','stage_details = public.tracker_submission_date(v_stages,v_row.submitted_on,''applied''),');
  execute replace(body,'stage_details=stage_details where id=p_job_id',
    'stage_details=public.tracker_submission_date(stage_details,v_row.submitted_on,status) where id=p_job_id');

  body := pg_get_functiondef('public.update_job_submission_details(uuid,uuid,jsonb,text)'::regprocedure);
  execute replace(body,'stage_details = stage_details,',
    'stage_details = public.tracker_submission_date(stage_details,submission.submitted_on,status),');

  body := pg_get_functiondef('public.reopen_tracker_process(uuid,uuid,text,date,text,bigint,boolean)'::regprocedure);
  body := replace(body, 'ended->''source_stage''',
    'private.tracker_stage_source(job.status,job.stage_details,job.activities)');
  execute replace(replace(body,'恢复流程',''),'恢复面试','');
end;
$migration$;

-- 待清理行就是重试依据，不再为每次请求另建监控记录。
create or replace function private.dispatch_submission_cleanup()
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  project_url text;
  token text;
  owner uuid;
  sent integer := 0;
begin
  if not exists (select from private.deleted_submission_files) then return 0; end if;

  -- 地址只能由管理员在 Vault 设置。允许自托管 HTTPS 主机与端口，拒绝用户信息、路径和查询串。
  select rtrim(decrypted_secret,'/') into project_url from vault.decrypted_secrets
    where name = 'resume_backend_project_url';
  select decrypted_secret into token from vault.decrypted_secrets
    where name = 'resume_backend_maintenance_token';
  if project_url is null
    or project_url !~ '^https://[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?([.][A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*(:[1-9][0-9]{0,4})?$'
    or substring(project_url from ':([0-9]{1,5})$')::int > 65535
    or token is null or length(token) < 32 then
    return 0;
  end if;

  for owner in
    select owner_id from private.deleted_submission_files
    group by owner_id order by random() limit 10
  loop
    begin
      perform net.http_post(
        url => project_url || '/functions/v1/job-submissions/cleanup',
        body => jsonb_build_object('owner', owner),
        headers => jsonb_build_object(
          'Authorization', 'Bearer ' || token, 'Content-Type', 'application/json'
        ),
        timeout_milliseconds => 30000
      );
      sent := sent + 1;
    exception when others then
      raise warning 'submission_enqueue_failed';
    end;
  end loop;

  return sent;
end;
$$;

commit;
