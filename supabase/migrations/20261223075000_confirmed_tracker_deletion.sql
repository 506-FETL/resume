begin;

-- 更正投递原件不推进岗位业务时间。只追加主投递身份和更正时间，沿用卡片的聚合读取。
create or replace view public.tracker_job_cards with (security_invoker = true) as
select j.id, j.user_id, j.created_at, j.updated_at, j.company, j.company_logo,
  j.tracker_company_id, j.recruitment_batch, j.referred_from_job_id, j.position,
  j.location, j.salary, j.job_url, j.resume_id, j.status, coalesce(j.archived, false) as archived,
  j.next_action, j.next_action_date, j.focused_at,
  facts.has_primary as has_submission, facts.unresolved as unresolved_submissions,
  j.board_rank, j.workflow_revision, facts.primary_submission_id, facts.material_updated_at
from public.company j
cross join lateral (
  select coalesce(bool_or(s.is_primary), false) as has_primary,
    count(*) > 0 and not bool_or(s.is_primary) as unresolved,
    max(s.id::text) filter (where s.is_primary)::uuid as primary_submission_id,
    max(s.supplemented_at) filter (where s.is_primary) as material_updated_at
  from public.job_submissions s where s.job_id = j.id and s.user_id = j.user_id
) facts;

-- 仅登记本次确认删除所涉及的文件。路径由服务端上传生成，客户端不能写入或指定待清理路径。
create table private.deleted_submission_files (
  owner_id uuid not null,
  submission_id uuid not null,
  file_path text not null,
  queued_at timestamptz not null default clock_timestamp(),
  primary key (owner_id, file_path),
  check (file_path ~ ('^' || owner_id::text || '/' || submission_id::text ||
    '/[A-Za-z0-9_-]+[.](pdf|docx)$'))
);
revoke all on private.deleted_submission_files from public, anon, authenticated, service_role;

create function private.has_deleted_submission_files()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.deleted_submission_files where owner_id = auth.uid());
$$;
revoke all on function private.has_deleted_submission_files() from public, anon;
grant execute on function private.has_deleted_submission_files() to authenticated;

create index job_submission_revision_file_path
  on public.job_submission_revisions ((before_snapshot->>'file_path'))
  where before_snapshot->>'file_path' is not null;

-- Storage 已无原件才结清。断网、部分删除和重复调用都可从未结项继续。
-- 所有新文件均在 Edge 分配独立路径，不能从请求指定或复用已登记路径。
create function public.pending_deleted_submission_files(p_owner uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  paths text[];
begin
  delete from private.deleted_submission_files q where q.owner_id = p_owner
    and not exists (select 1 from storage.objects o
      where o.bucket_id = 'job-submission-materials' and o.name = q.file_path);

  select array(
    select q.file_path from private.deleted_submission_files q
    where q.owner_id = p_owner
      and not exists (select 1 from public.job_submissions s where s.file_path = q.file_path)
      and not exists (select 1 from public.job_submission_revisions r
        where r.before_snapshot->>'file_path' = q.file_path)
    order by q.queued_at, q.file_path limit 100
  ) into paths;
  return paths;
end;
$$;
revoke all on function public.pending_deleted_submission_files(uuid) from public, anon, authenticated;
grant execute on function public.pending_deleted_submission_files(uuid) to service_role;

create function public.delete_confirmed_tracker_job(
  p_job_id uuid, p_company text, p_position text, p_updated_at timestamptz, p_workflow_revision bigint,
  p_focused_at timestamptz, p_submission_id uuid, p_material_updated_at timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  job public.company%rowtype;
  submission_id uuid;
  material_updated_at timestamptz;
  deleted_id uuid;
begin
  -- 首次投递、原件更正、主记录选择和删除共用公司、岗位的锁顺序。
  job := private.lock_tracker_workflow(p_job_id);
  select s.id, s.supplemented_at into submission_id, material_updated_at
  from public.job_submissions s
  where s.job_id = p_job_id and s.user_id = auth.uid() and s.is_primary;

  if p_updated_at is null
     or job.company is distinct from p_company
     or job.position is distinct from p_position
     or coalesce(job.updated_at,job.created_at) is distinct from p_updated_at
     or job.workflow_revision is distinct from p_workflow_revision
     or job.focused_at is distinct from p_focused_at
     or submission_id is distinct from p_submission_id
     or material_updated_at is distinct from p_material_updated_at then
    raise exception 'job_deletion_conflict' using errcode = 'PS409';
  end if;

  insert into private.deleted_submission_files (owner_id, submission_id, file_path)
  select s.user_id, s.id, m.path
  from public.job_submissions s
  cross join lateral (
    select s.file_path as path
    union
    select r.before_snapshot->>'file_path' from public.job_submission_revisions r
    where r.submission_id = s.id and r.user_id = s.user_id
  ) m
  where s.user_id = auth.uid() and s.job_id = p_job_id and m.path is not null
  on conflict do nothing;

  delete from public.company where id = p_job_id and user_id = auth.uid()
    returning id into strict deleted_id;
  return jsonb_build_object('id',deleted_id,'cleanupPending',private.has_deleted_submission_files());
end;
$$;

revoke all on function public.delete_confirmed_tracker_job(uuid,text,text,timestamptz,bigint,timestamptz,uuid,timestamptz)
  from public, anon, authenticated;
grant execute on function public.delete_confirmed_tracker_job(uuid,text,text,timestamptz,bigint,timestamptz,uuid,timestamptz)
  to authenticated;
revoke delete on public.company from public, anon, authenticated;

-- 用现有岗位汇总带回本人是否需要继续清理，不返回路径，不在首屏增加查询。
create or replace function public.get_tracker_job_counts(p_today date, p_stale_before timestamptz, p_filters jsonb default '{}')
returns jsonb language sql stable security invoker set search_path = ''
as $$
  with grouped as (
    select coalesce(j.archived,false) as archived, j.status, count(*) as n,
      count(*) filter (where private.tracker_pending(j.status,coalesce(j.archived,false),j.next_action_date,j.updated_at,p_today,p_stale_before)) as pending
    from public.company j where j.user_id = (select auth.uid()) and private.tracker_matches_search(j.company,j.position,j.location,j.salary,j.tracker_company_id,j.focused_at,p_filters) group by 1,2
  ), facts as (
    select s.job_id, bool_or(s.is_primary) as confirmed from public.job_submissions s
    where coalesce((p_filters->>'includeHistory')::boolean,true) and s.user_id = (select auth.uid()) group by s.job_id
  ), history as (
    select count(*) filter(where f.confirmed) as applied, count(*) filter(where not f.confirmed) as unresolved,
      count(*) filter(where f.confirmed and private.tracker_has_response(j.status,j.stage_details,j.activities)) as responded
    from facts f join public.company j on j.id = f.job_id where j.user_id = (select auth.uid())
  )
  select jsonb_build_object('cleanupPending', private.has_deleted_submission_files(),
    'active', coalesce((select jsonb_object_agg(status,n) from grouped where not archived),'{}'),
    'archived', coalesce((select jsonb_object_agg(status,n) from grouped where archived),'{}'),
    'pendingByStage', coalesce((select jsonb_object_agg(status,pending) from grouped where not archived),'{}'),
    'pending', coalesce((select sum(pending) from grouped),0),
    'archivedTotal', (select count(*) from public.company j where coalesce((p_filters->>'includeHistory')::boolean,true) and j.user_id=(select auth.uid()) and j.archived),
    'historicalApplied', applied, 'responded', responded, 'unresolvedSubmissions', unresolved) from history;
$$;

commit;
