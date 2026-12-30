begin;
-- release: maintenance

-- 保留原清理周期和数据保留期，每张表每次最多处理一批。
create function private.cleanup_expired_data() returns void
language sql security invoker set search_path='' as $$
  delete from public.resume_comment_requests where ctid in (
    select ctid from public.resume_comment_requests
    where completed_at < now() - interval '48 hours'
       or (completed_at is null and response is null and created_at < now() - interval '48 hours')
    limit 5000
  );
  delete from public.resume_comment_rate_limits where ctid in (
    select ctid from public.resume_comment_rate_limits
    where updated_at < now() - interval '48 hours' and (blocked_until is null or blocked_until < now())
      and window_started_at + make_interval(secs => window_seconds) < now() limit 5000
  );
  delete from public.resume_share_rate_limits where ctid in (
    select ctid from public.resume_share_rate_limits
    where updated_at < now() - interval '48 hours' and (blocked_until is null or blocked_until < now())
      and window_started_at < now() - interval '48 hours' limit 5000
  );
  delete from public.resume_share_owner_rate_limits where ctid in (
    select ctid from public.resume_share_owner_rate_limits
    where updated_at < now() - interval '48 hours' and (blocked_until is null or blocked_until < now())
      and window_started_at < now() - interval '48 hours' limit 5000
  );
  delete from public.resume_comment_collaboration_members where ctid in (
    select ctid from public.resume_comment_collaboration_members
    where expires_at < now() - interval '1 day' or revoked_at < now() - interval '1 day' limit 5000
  );
  delete from public.resume_comment_collaboration_sessions where ctid in (
    select s.ctid from public.resume_comment_collaboration_sessions s
    where (s.expires_at < now() - interval '1 day' or s.revoked_at < now() - interval '1 day')
      and not exists (select from public.resume_comment_collaboration_members m where m.session_id=s.session_id)
    limit 5000
  );
  delete from public.ai_credit_requests where ctid in (
    select ctid from public.ai_credit_requests
    where state <> 'pending' and finalized_at < now() - interval '180 days' limit 5000
  );
  delete from cron.job_run_details where ctid in (
    select ctid from cron.job_run_details where end_time < now() - interval '7 days'
      and jobid in (select jobid from cron.job where jobname in ('resume-backend-ai-reconcile',
        'resume-backend-transient-cleanup','resume-github-stars-refresh','resume-submission-cleanup'))
    limit 5000
  );
$$;

create function private.refresh_github_stars() returns bigint
language plpgsql security invoker set search_path='' as $$
declare
  project_url text;
  token text;
begin
  select rtrim(decrypted_secret,'/') into project_url from vault.decrypted_secrets
    where name='resume_backend_project_url';
  select decrypted_secret into token from vault.decrypted_secrets
    where name='resume_backend_maintenance_token';
  if project_url is null or project_url !~ '^https://[A-Za-z0-9.-]+(:[1-9][0-9]{0,4})?$'
    or token is null or length(token)<32 then
    raise exception 'maintenance_config_invalid';
  end if;
  return net.http_post(
    url => project_url || '/functions/v1/github-stars-refresh', body => '{}'::jsonb,
    headers => jsonb_build_object('Authorization','Bearer '||token,'Content-Type','application/json'),
    timeout_milliseconds => 10000
  );
end;
$$;
revoke all on function private.cleanup_expired_data(), private.refresh_github_stars()
  from public, anon, authenticated, service_role;

-- 撤销任务后无法按名称找到旧日志，只清理本次下线的三个任务。
do $$
declare
  retired bigint;
begin
  for retired in select jobid from cron.job where jobname in (
    'resume-backend-edge-dispatch-reconcile','resume-backend-transient-catchup','resume-backend-ops-monitor'
  ) loop
    perform cron.unschedule(retired);
    delete from cron.job_run_details where jobid=retired;
  end loop;
end;
$$;

-- 开关直接交给 pg_cron，升级不会启动原来停用的清理和出站请求。
select cron.alter_job(jobid, command := 'select public.reconcile_expired_ai_credit_requests(200);')
  from cron.job where jobname='resume-backend-ai-reconcile';
select cron.alter_job(jobid, command := 'select private.cleanup_expired_data();',
                      active := active and cleanup_enabled)
  from cron.job, private.backend_maintenance_config where jobname='resume-backend-transient-cleanup';
select cron.alter_job(jobid, command := 'select private.refresh_github_stars();',
                      active := active and (edge_jobs_enabled or github_stars_refresh_enabled))
  from cron.job, private.backend_maintenance_config where jobname='resume-github-stars-refresh';

drop function public.record_backend_operation(uuid,text,text,text,text,text,integer,integer),
  public.evaluate_backend_ops_alerts_v1(integer), public.ack_backend_alert_delivery_v1(text[]),
  private.preview_backend_transient_cleanup_v1(integer), private.cleanup_backend_transient_data_v1(integer),
  private.run_ai_reconciliation_job_v1(integer), private.set_backend_maintenance_flags_v1(boolean,boolean),
  private.invoke_backend_edge_job_v1(text), private.reconcile_backend_edge_dispatches_v1(integer);

drop table private.backend_edge_dispatches, private.backend_maintenance_runs, private.backend_maintenance_config,
  private.backend_alert_state, private.backend_operation_metrics, private.backend_error_events,
  private.ai_usage_daily_rollups;

-- 这三项只从触发器、表约束或有权限的写入事务调用。
revoke all on function private.advance_ai_message_revision(), private.valid_rich_field_hashes(jsonb),
  private.apply_ats_suggestions(bigint,uuid,jsonb) from public, anon, authenticated, service_role;

commit;
