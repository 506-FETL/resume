begin;
-- release: maintenance

-- 仅一次转换旧状态活动，已有的结构化字段和用户笔记保持原样。
with labels(label,stage) as (
  values ('已保存','saved'),('已投递','applied'),('测评中','assessment'),
    ('筛选中','screen'),('笔试中','written'),('面试中','interview'),
    ('已录用','offer'),('已结束','rejected')
), converted as (
  select j.id, jsonb_agg(
    case when e->>'type'='status_change' and not e ?| array['from_stage','to_stage']
    then e || jsonb_strip_nulls(jsonb_build_object('from_stage',f.stage,'to_stage',t.stage))
    else e end order by ord
  ) as events
  from public.company j
  cross join lateral jsonb_array_elements(nullif(j.activities,'null')) with ordinality a(e,ord)
  left join labels f on e->>'note' in ('结束于：'||f.label,'录用于：'||f.label)
  left join labels t on right(e->>'label',length(t.label)+2)='「'||t.label||'」'
  group by j.id
)
update public.company j set activities=c.events from converted c
where j.id=c.id and j.activities is distinct from c.events;

with ended as (
  select j.id,a.ord,private.tracker_stage_source(j.status,j.stage_details,j.activities) as source
  from public.company j
  cross join lateral jsonb_array_elements(nullif(j.stage_details,'null')) with ordinality a(d,ord)
  where j.status in ('rejected','offer') and d->>'stage'=j.status and not d ? 'source_stage'
)
update public.company j set stage_details=jsonb_set(j.stage_details,array[(e.ord-1)::text,'source_stage'],to_jsonb(e.source))
from ended e where j.id=e.id and e.source is not null;

create or replace function private.tracker_stage_source(p_status text, p_stages jsonb, p_activities jsonb) returns text
language plpgsql immutable security invoker set search_path = '' as $$
declare
  stages constant text[] := array['saved','applied','assessment','screen','written','interview'];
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
    if p_status = 'offer' and event ->> 'to_stage' is distinct from 'offer' then return null; end if;
    if event ->> 'to_stage' = any(stages) then return event ->> 'to_stage'; end if;
    if event ->> 'from_stage' = any(stages) then return event ->> 'from_stage'; end if;
    if p_status = 'offer' then return null; end if;
  end loop;

  select case when count(*) = 1 then min(d ->> 'stage') end into source
  from jsonb_array_elements(p_stages) d
  where d ->> 'stage' = any(stages) and d ->> 'status' = '进行中' and p_status = 'rejected';
  return source;
end;
$$;

create or replace function private.tracker_has_response(p_status text, p_stages jsonb, p_activities jsonb)
returns boolean language plpgsql immutable security invoker set search_path = '' as $$
declare
  response_stages constant text[] := array['assessment','screen','written','interview','offer'];
  events jsonb := coalesce(nullif(p_activities, 'null'), '[]');
  details jsonb := coalesce(nullif(p_stages, 'null'), '[]');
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

  return p_status = 'rejected' and coalesce(
    private.tracker_stage_source(p_status, details, events) = any(response_stages), false
  );
end;
$$;

-- 已选原件优先，否则取最新记录。其余原件和全部更正都归入同一份历史。
create temporary table merged_submissions on commit drop as
select * from (
  select id,first_value(id) over (partition by job_id order by is_primary desc,created_at desc,id desc) as target
  from public.job_submissions
) ranked where id<>target;

update public.job_submission_revisions r set submission_id=m.target
from merged_submissions m where r.submission_id=m.id;
insert into public.job_submission_revisions(user_id,submission_id,created_at,reason,before_snapshot)
select s.user_id,m.target,s.created_at,'历史投递记录',to_jsonb(s)
from public.job_submissions s join merged_submissions m on s.id=m.id;
delete from public.job_submissions s using merged_submissions m where s.id=m.id;

drop function public.resolve_job_submission(uuid,uuid,uuid);
drop table if exists private.retired_submission_corrections;

-- 分页函数返回视图行类型，列变更后按原排序和游标规则重新绑定。
do $migration$
declare
  page text := pg_get_functiondef('public.get_tracker_job_page(boolean,boolean,integer,text,timestamptz,uuid,jsonb)'::regprocedure);
  save text := pg_get_functiondef('public.save_job_submission_material(uuid,uuid,uuid,jsonb,jsonb,boolean,text)'::regprocedure);
begin
  drop function public.get_tracker_job_page(boolean,boolean,integer,text,timestamptz,uuid,jsonb);
  drop view public.tracker_job_cards;
  alter table public.job_submissions drop column is_primary, add unique(job_id);
  create view public.tracker_job_cards with (security_invoker=true) as
  select j.id,j.user_id,j.created_at,j.updated_at,j.company,j.company_logo,
    j.tracker_company_id,j.recruitment_batch,j.referred_from_job_id,j.position,
    j.location,j.salary,j.job_url,j.resume_id,j.status,coalesce(j.archived,false) as archived,
    j.next_action,j.next_action_date,j.focused_at,s.id is not null as has_submission,
    j.board_rank,j.workflow_revision,s.id as primary_submission_id,s.supplemented_at as material_updated_at
  from public.company j left join public.job_submissions s on s.job_id=j.id and s.user_id=j.user_id;
  execute page;
  execute replace(pg_get_functiondef(
    'public.get_workspace_job_summary(uuid,date,timestamptz,date)'::regprocedure), ' and s.is_primary', '');

  save := replace(save,' order by is_primary desc limit 1','');
  save := regexp_replace(save,'[^\n]*submission_needs_resolution[^\n]*\n','');
  save := replace(replace(save,'(is_primary,id,','(id,'),'values(true,p_id,','values(p_id,');
  execute replace(save,' and is_primary','');
  execute replace(pg_get_functiondef('public.update_job_submission_details(uuid,uuid,jsonb,text)'::regprocedure),' and is_primary','');
  execute replace(pg_get_functiondef('public.enforce_tracker_process()'::regprocedure),' and is_primary','');
end;
$migration$;
revoke all on public.tracker_job_cards from public,anon,authenticated,service_role;
grant select on public.tracker_job_cards to authenticated;
revoke all on function public.get_tracker_job_page from public,anon,service_role;
grant execute on function public.get_tracker_job_page to authenticated;

create or replace function public.get_tracker_job_counts(p_today date, p_stale_before timestamptz, p_filters jsonb default '{}')
returns jsonb language sql stable security invoker set search_path = ''
as $$
  with grouped as (
    select coalesce(j.archived,false) as archived, j.status, count(*) as n,
      count(*) filter (where private.tracker_pending(j.status,coalesce(j.archived,false),j.next_action_date,j.updated_at,p_today,p_stale_before)) as pending
    from public.company j where j.user_id = (select auth.uid()) and private.tracker_matches_search(j.company,j.position,j.location,j.salary,j.tracker_company_id,j.focused_at,p_filters) group by 1,2
  ), history as (
    select count(*) as applied,
      count(*) filter(where private.tracker_has_response(j.status,j.stage_details,j.activities)) as responded
    from public.job_submissions s join public.company j on j.id=s.job_id and j.user_id=s.user_id
    where coalesce((p_filters->>'includeHistory')::boolean,true) and j.user_id = (select auth.uid())
  )
  select jsonb_build_object(
    'active', coalesce((select jsonb_object_agg(status,n) from grouped where not archived),'{}'),
    'archived', coalesce((select jsonb_object_agg(status,n) from grouped where archived),'{}'),
    'pendingByStage', coalesce((select jsonb_object_agg(status,pending) from grouped where not archived),'{}'),
    'pending', coalesce((select sum(pending) from grouped),0),
    'archivedTotal', (select count(*) from public.company j where coalesce((p_filters->>'includeHistory')::boolean,true) and j.user_id=(select auth.uid()) and j.archived),
    'historicalApplied', applied, 'responded', responded) from history;
$$;

commit;
