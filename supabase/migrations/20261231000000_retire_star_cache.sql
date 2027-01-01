begin;
-- release: maintenance

do $$
declare retired bigint;
begin
  select jobid into retired from cron.job where jobname='resume-github-stars-refresh';
  if found then
    perform cron.unschedule(retired);
    delete from cron.job_run_details where jobid=retired;
  end if;
end;
$$;

drop function private.refresh_github_stars(), public.get_app_github_stars();
drop table public.github_stars;

commit;
