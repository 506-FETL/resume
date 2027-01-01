begin;
-- release: maintenance

drop function public.delete_confirmed_tracker_job(uuid,text,text,timestamptz,bigint,uuid,timestamptz);

-- Edge 从已校验的登录令牌取得 p_owner。原件和历次更正文件一起登记，存储失败可续清。
create function public.delete_tracker_jobs(p_owner uuid, p_job_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  queued boolean;
  removed integer;
begin
  insert into private.deleted_submission_files (owner_id, submission_id, file_path)
  select s.user_id, s.id, m.path
  from public.job_submissions s
  cross join lateral (
    select s.file_path as path
    union
    select r.before_snapshot->>'file_path' from public.job_submission_revisions r
    where r.submission_id = s.id and r.user_id = s.user_id
  ) m
  where s.user_id = p_owner and s.job_id = any(p_job_ids) and m.path is not null
  on conflict do nothing;

  queued := found;
  delete from public.company where user_id = p_owner and id = any(p_job_ids);
  get diagnostics removed = row_count;
  if removed <> cardinality(p_job_ids) then
    raise exception 'job_not_found' using errcode = '42501';
  end if;
  return jsonb_build_object('deleted',removed,'queued',queued);
end;
$$;
revoke all on function public.delete_tracker_jobs(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.delete_tracker_jobs(uuid,uuid[]) to service_role;

-- 删除时直接清理。每小时仅接续未完成的批次。
select cron.alter_job(jobid, schedule := '17 * * * *')
  from cron.job where jobname = 'resume-submission-cleanup';
commit;
