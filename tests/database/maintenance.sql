do $test$
begin
  assert to_regclass('private.backend_maintenance_runs') is null;
  assert to_regclass('private.backend_edge_dispatches') is null;
  assert not has_function_privilege('service_role','private.cleanup_expired_data()','execute');
  assert (select array_agg(jobname order by jobname) from cron.job) = array[
    'other-job','resume-backend-ai-reconcile','resume-backend-transient-cleanup',
    'resume-github-stars-refresh','resume-submission-cleanup'
  ];
  assert (select not active and command='select private.cleanup_expired_data(), private.cleanup_expired_imports();'
    from cron.job where jobname='resume-backend-transient-cleanup');
  assert (select active and command='select private.refresh_github_stars();'
    from cron.job where jobname='resume-github-stars-refresh');

  perform private.cleanup_expired_data();
  assert (
    select array_agg(d.jobid) from cron.job_run_details d left join cron.job j using (jobid)
    where j.jobid is null
  ) = array[999::bigint], '仅删除本次下线的三个任务的日志';
  assert (select count(*)=3 from cron.job_run_details join cron.job using(jobid)
          where jobname='other-job'), '不能清理其他应用的日志';
  assert (select count(*)=8 from cron.job_run_details join cron.job using(jobid)
          where jobname<>'other-job' and (end_time is null or end_time=now()));
  assert (select count(*)=12 from cron.job_run_details);
end
$test$;

do $admission$
declare
  actor uuid := gen_random_uuid();
  digest text := repeat('a',64);
  claim jsonb;
begin
  insert into auth.users(id) values(actor);
  insert into public.job_profile_requests(user_id,content_hash,version,status,expires_at)
    values(actor,digest,1,'failed',now()-interval '1 hour');
  insert into public.resume_import_requests(user_id,content_hash,version,status,expires_at)
    values(actor,digest,1,'failed',now()-interval '1 hour');
  claim := public.reserve_job_profile(actor,digest,1::smallint,1,10);
  assert claim->>'state'='reserved';
  assert public.reserve_job_profile(actor,digest,1::smallint,1,10)->>'state'='processing';
  assert public.reserve_job_profile(actor,repeat('b',64),1::smallint,1,10)->>'state'='rate_limited';
  assert public.finish_job_profile(actor,digest,1::smallint,(claim->>'leaseId')::uuid,'{"company":"示例"}');
  assert public.reserve_job_profile(actor,digest,1::smallint,0,0)->>'state'='cached';
  assert public.reserve_resume_import(actor,repeat('b',64),1::smallint,1,1)->>'state'='reserved';
  assert exists(select from public.resume_import_requests where user_id=actor and content_hash=digest);
  perform private.cleanup_expired_imports();
  assert not exists(select from public.resume_import_requests where user_id=actor and content_hash=digest);
  assert public.reserve_job_profile(actor,digest,1::smallint)->>'state'='cached';
  for i in 1..3 loop
    claim := public.reserve_resume_import(actor,digest,1::smallint,4,4);
    assert claim->>'state'='reserved', '两次临时失败后仍可重试';
    assert public.finish_resume_import(actor,digest,1::smallint,(claim->>'leaseId')::uuid,null);
    claim := public.reserve_job_profile(actor,repeat('c',64),1::smallint,4,4);
    assert claim->>'state'='reserved', 'JD 识别失败后仍可重试';
    assert public.finish_job_profile(actor,repeat('c',64),1::smallint,(claim->>'leaseId')::uuid,null);
  end loop;
  assert public.reserve_resume_import(actor,digest,1::smallint,4,10)->>'state'='rate_limited';
  assert public.reserve_job_profile(actor,repeat('c',64),1::smallint,10,4)->>'state'='rate_limited';
end
$admission$;
