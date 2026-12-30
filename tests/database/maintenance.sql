do $test$
begin
  assert to_regclass('private.backend_maintenance_runs') is null;
  assert to_regclass('private.backend_edge_dispatches') is null;
  assert not has_function_privilege('service_role','private.cleanup_expired_data()','execute');
  assert (select array_agg(jobname order by jobname) from cron.job) = array[
    'other-job','resume-backend-ai-reconcile','resume-backend-transient-cleanup',
    'resume-github-stars-refresh','resume-submission-cleanup'
  ];
  assert (select not active and command='select private.cleanup_expired_data();'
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
