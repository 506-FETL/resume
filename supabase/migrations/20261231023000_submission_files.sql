begin;
-- release: maintenance

-- 未核销的旧文件必须先由旧任务清完。已从存储消失的记录无需迁移。
do $migration$
declare retired bigint;
begin
  if exists (
    select from private.deleted_submission_files q join storage.objects o on o.name=q.file_path
    where o.bucket_id='job-submission-materials'
  ) then
    raise exception 'unfinished_submission_cleanup' using errcode='55006';
  end if;

  select jobid into retired from cron.job where jobname='resume-submission-cleanup';
  if found then
    perform cron.unschedule(retired);
    delete from cron.job_run_details where jobid=retired;
  end if;
end;
$migration$;

-- 路径只来自当前登录用户的原件与更正历史，不接受客户端提交的文件路径。
create or replace function public.delete_tracker_jobs(p_owner uuid,p_job_ids uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  paths text[];
  removed integer;
begin
  select array(
    select distinct m.path
    from public.job_submissions s
    cross join lateral (
      select s.file_path as path
      union all
      select r.before_snapshot->>'file_path' from public.job_submission_revisions r
      where r.submission_id=s.id and r.user_id=s.user_id
    ) m
    where s.user_id=p_owner and s.job_id=any(p_job_ids) and starts_with(m.path,p_owner::text||'/')
  ) into paths;

  delete from public.company where user_id=p_owner and id=any(p_job_ids);
  get diagnostics removed = row_count;
  if removed <> cardinality(p_job_ids) then
    raise exception 'job_not_found' using errcode='42501';
  end if;
  return jsonb_build_object('deleted',removed,'file_paths',paths);
end;
$$;

drop function private.dispatch_submission_cleanup(),private.has_deleted_submission_files(),
  public.pending_deleted_submission_files(uuid);
drop table private.deleted_submission_files;
drop index public.job_submission_revision_file_path;
commit;
