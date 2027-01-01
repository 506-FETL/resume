begin;
-- release: maintenance

-- 跟进可独立保存。只有推进阶段时顺带提交的跟进才随流程一起写入。
grant update(next_action,next_action_date) on public.company to authenticated;
drop trigger stamp_tracker_workflow on public.company;
create trigger stamp_tracker_workflow before update of
  status,stage_details,interview_sub_stages,activities
  on public.company for each row execute function private.stamp_tracker_workflow();

create or replace function public.write_tracker_workflow(
  p_job_id uuid, p_expected_revision bigint, p_patch jsonb
) returns public.company language plpgsql security definer set search_path = '' as $$
declare
  job public.company;
  target text := p_patch->>'status';
begin
  if jsonb_typeof(p_patch) is distinct from 'object' or p_patch='{}'
     or p_patch - array['status','stage_details','interview_sub_stages','activities',
                        'next_action','next_action_date'] <> '{}'
     or (p_patch ?| array['next_action','next_action_date'] and not (p_patch ? 'status'))
     or (p_patch ? 'status' and (target is null or not (p_patch ?& array['stage_details','interview_sub_stages','activities'])))
     or (p_patch ? 'stage_details' and jsonb_typeof(p_patch->'stage_details') <> 'array')
     or (p_patch ? 'interview_sub_stages' and jsonb_typeof(p_patch->'interview_sub_stages') <> 'array')
     or (p_patch ? 'activities' and jsonb_typeof(p_patch->'activities') <> 'array') then
    raise exception 'invalid_transition' using errcode='22023';
  end if;
  job := private.lock_tracker_workflow(p_job_id);
  if job.workflow_revision is distinct from p_expected_revision then
    raise exception 'workflow_revision_conflict' using errcode='PS409';
  end if;
  if job.status='rejected' and target in ('applied','assessment','screen','written','interview') then
    raise exception 'reopen_required' using errcode='P0001';
  end if;
  job := jsonb_populate_record(job,p_patch);
  update public.company set status=job.status, stage_details=job.stage_details,
    interview_sub_stages=job.interview_sub_stages, activities=job.activities,
    next_action=job.next_action, next_action_date=job.next_action_date
    where id=p_job_id returning * into strict job;
  return job;
end;
$$;

commit;
