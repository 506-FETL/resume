do $test$
begin
  assert to_regclass('private.backend_maintenance_runs') is null;
  assert to_regclass('private.backend_edge_dispatches') is null;
  assert to_regclass('public.github_stars') is null;
  assert to_regprocedure('public.get_app_github_stars()') is null;
  assert to_regprocedure('private.refresh_github_stars()') is null;
  assert not has_function_privilege('service_role','private.cleanup_expired_data()','execute');
  assert (select array_agg(jobname order by jobname) from cron.job) = array[
    'other-job','resume-backend-ai-reconcile','resume-backend-transient-cleanup'
  ];
  assert (select not active and command='select private.cleanup_expired_data(), private.cleanup_expired_imports();'
    from cron.job where jobname='resume-backend-transient-cleanup');
  assert to_regclass('private.deleted_submission_files') is null;
  assert to_regprocedure('private.dispatch_submission_cleanup()') is null;
  assert to_regprocedure('private.has_deleted_submission_files()') is null;
  assert to_regprocedure('public.pending_deleted_submission_files(uuid)') is null;
  perform private.cleanup_expired_data();
  assert (
    select array_agg(d.jobid) from cron.job_run_details d left join cron.job j using (jobid)
    where j.jobid is null
  ) = array[999::bigint], '仅删除本次下线任务的日志';
  assert (select count(*)=3 from cron.job_run_details join cron.job using(jobid)
          where jobname='other-job'), '不能清理其他应用的日志';
  assert (select count(*)=4 from cron.job_run_details join cron.job using(jobid)
          where jobname<>'other-job' and (end_time is null or end_time=now()));
  assert (select count(*)=8 from cron.job_run_details);
end
$test$;

do $rate$
declare
  link uuid := (select owner_id from submission_upgrade);
  thread uuid := (select submission_id from submission_upgrade);
begin
  assert to_regclass('public.resume_share_rate_limits') is null;
  assert to_regclass('public.resume_share_owner_rate_limits') is null;
  assert to_regclass('public.resume_comment_rate_limits') is null;
  assert not public.consume_resume_share_password_attempt(link,'ip',1,900,900);
  assert not public.consume_resume_share_owner_write(link,1,60,60);
  assert public.consume_resume_share_password_attempt(link,'link',1,900,900);
  perform public.clear_resume_share_password_attempts(link,'ip');
  assert public.consume_resume_share_password_attempt(link,'ip',1,900,900);
  assert not public.consume_resume_share_password_attempt(link,'link',1,900,900);
  for i in 2..5 loop
    assert public.check_resume_comment_rate_limit('anonymous:guest','network',link,thread)=0;
  end loop;
  assert public.check_resume_comment_rate_limit('anonymous:guest','network',link,thread)>0;
  assert public.check_resume_comment_rate_limit('anonymous:guest','network',link,null)=0;
  assert not has_function_privilege('authenticated','public.check_resume_comment_rate_limit(text,text,uuid,uuid)','execute');
  assert not has_table_privilege('authenticated','private.resume_rate_limits','select');
end
$rate$;

do $settlement$
declare
  actor uuid := gen_random_uuid();
  request uuid := gen_random_uuid();
begin
  insert into auth.users(id) values(actor);
  assert to_regprocedure('public.mark_ai_request_delivery_started(uuid,uuid,text)') is null;
  assert (public.reserve_ai_credits(actor,request,1,'chat')->>'ok')::boolean;
  assert public.settle_ai_credit_request(request,gen_random_uuid(),'completed')->>'error' = 'request_not_found';
  assert (public.settle_ai_credit_request(request,actor,'completed',2,3,5)->>'ok')::boolean;
  assert (public.settle_ai_credit_request(request,actor,'completed',2,3,5)->>'replayed')::boolean;
  assert (select state='settled' and delivery_state='completed' and total_tokens=5 from public.ai_credit_requests where request_id=request);
  assert (select consumed_credits=1 from public.ai_quota_daily_usage where user_id=actor);
end
$settlement$;

do $admission$
declare
  actor uuid := gen_random_uuid();
  digest text := repeat('a',64);
  claim jsonb;
begin
  insert into auth.users(id) values(actor);
  insert into public.recognition_cache values('resume',actor,digest,1,'{}',now()-interval '1 hour');
  claim := public.reserve_recognition('job',actor,digest,1::smallint,1,10);
  assert claim->>'state'='reserved' and not (claim ? 'leaseId');
  assert public.reserve_recognition('job',actor,digest,1::smallint,1,10)->>'state'='rate_limited';
  insert into public.recognition_cache values('job',actor,digest,1,'{"company":"示例"}',now()+interval '24 hours');
  assert public.reserve_recognition('job',actor,digest,1::smallint,0,0)->>'state'='cached';
  assert public.reserve_recognition('resume',actor,digest,1::smallint,1,1)->>'state'='reserved';
  perform private.cleanup_expired_imports();
  assert not exists(select from public.recognition_cache where kind='resume' and user_id=actor);
  assert public.reserve_recognition('job',actor,digest,1::smallint)->>'state'='cached';
  for i in 1..3 loop
    assert public.reserve_recognition('resume',actor,digest,1::smallint,4,4)->>'state'='reserved';
    assert public.reserve_recognition('job',actor,repeat('c',64),1::smallint,4,4)->>'state'='reserved';
  end loop;
  assert public.reserve_recognition('resume',actor,digest,1::smallint,4,10)->>'state'='rate_limited';
  assert public.reserve_recognition('job',actor,repeat('c',64),1::smallint,10,4)->>'state'='rate_limited';
  assert (select attempts=4 from public.recognition_daily_attempts where kind='job' and scope='user:'||actor);
end
$admission$;
