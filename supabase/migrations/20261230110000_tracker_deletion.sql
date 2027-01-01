begin;
-- release: maintenance

-- 星标不改变岗位内容、流程或投递原件，取消关注无需重新确认删除。
drop function public.delete_confirmed_tracker_job(uuid,text,text,timestamptz,bigint,timestamptz,uuid,timestamptz);
create function public.delete_confirmed_tracker_job(
  p_job_id uuid, p_company text, p_position text, p_updated_at timestamptz, p_workflow_revision bigint,
  p_submission_id uuid, p_material_updated_at timestamptz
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

revoke all on function public.delete_confirmed_tracker_job from public,anon,service_role;
grant execute on function public.delete_confirmed_tracker_job to authenticated;

commit;
