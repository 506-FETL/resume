begin;
-- release: maintenance

-- 岗位、投递记录和附件清理登记仍在同一事务提交。客户端只接收删除结果。
create or replace function public.delete_confirmed_tracker_job(
  p_job_id uuid, p_company text, p_position text, p_updated_at timestamptz, p_workflow_revision bigint,
  p_focused_at timestamptz, p_submission_id uuid, p_material_updated_at timestamptz
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  job public.company%rowtype;
  submission_id uuid;
  material_updated_at timestamptz;
  deleted_id uuid;
begin
  -- 先锁岗位，再锁主投递。若原件更正先提交，按最新附件版本复核删除确认。
  job := private.lock_tracker_workflow(p_job_id);
  select s.id, s.supplemented_at into submission_id, material_updated_at
  from public.job_submissions s
  where s.job_id = p_job_id and s.user_id = auth.uid() and s.is_primary
  for update;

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
  return jsonb_build_object('id',deleted_id);
end;
$$;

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
  select jsonb_build_object(
    'active', coalesce((select jsonb_object_agg(status,n) from grouped where not archived),'{}'),
    'archived', coalesce((select jsonb_object_agg(status,n) from grouped where archived),'{}'),
    'pendingByStage', coalesce((select jsonb_object_agg(status,pending) from grouped where not archived),'{}'),
    'pending', coalesce((select sum(pending) from grouped),0),
    'archivedTotal', (select count(*) from public.company j where coalesce((p_filters->>'includeHistory')::boolean,true) and j.user_id=(select auth.uid()) and j.archived),
    'historicalApplied', applied, 'responded', responded, 'unresolvedSubmissions', unresolved) from history;
$$;

revoke all on function private.has_deleted_submission_files()
  from public, anon, authenticated, service_role;

-- 复用现有 pg_net 回执核对任务。HTTP 错误和响应丢失均由它记录，文件登记仍由 Edge 核销。
alter table private.backend_edge_dispatches
  drop constraint backend_edge_dispatches_function_check,
  add constraint backend_edge_dispatches_function_check
    check (function_name in ('github-stars-refresh','backend-ops-monitor','job-submissions'));

create function private.dispatch_submission_cleanup()
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  project_url text;
  token text;
  owner uuid;
  sent integer := 0;
  request_id bigint;
  run_id bigint;
  started timestamptz := clock_timestamp();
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
    insert into private.backend_maintenance_runs(job_name,outcome,error_code,started_at,finished_at,duration_ms)
      values ('submission_cleanup','failed','submission_config_invalid',started,clock_timestamp(),0);
    return 0;
  end if;

  for owner in
    select owner_id from private.deleted_submission_files
    group by owner_id order by random() limit 10
  loop
    started := clock_timestamp();
    begin
      request_id := net.http_post(
        url => project_url || '/functions/v1/job-submissions/cleanup',
        body => jsonb_build_object('owner', owner),
        headers => jsonb_build_object(
          'Authorization', 'Bearer ' || token, 'Content-Type', 'application/json'
        ),
        timeout_milliseconds => 30000
      );
      insert into private.backend_maintenance_runs(job_name,outcome,details,started_at,finished_at,duration_ms)
        values ('submission_cleanup','queued',jsonb_build_object('requestId',request_id),
          started,clock_timestamp(),0) returning id into run_id;
      insert into private.backend_edge_dispatches(request_id,maintenance_run_id,function_name,dispatched_at)
        values (request_id,run_id,'job-submissions',started);
      sent := sent + 1;
    exception when others then
      -- 每位所有者单独回滚，异常文本可能携带请求头和文件路径。
      insert into private.backend_maintenance_runs(job_name,outcome,error_code,started_at,finished_at,duration_ms)
        values ('submission_cleanup','failed','submission_enqueue_failed',started,clock_timestamp(),0);
    end;
  end loop;

  return sent;
end;
$$;
revoke all on function private.dispatch_submission_cleanup()
  from public, anon, authenticated, service_role;

select cron.schedule('resume-submission-cleanup', '*/5 * * * *',
  $job$select private.dispatch_submission_cleanup();$job$);

commit;
