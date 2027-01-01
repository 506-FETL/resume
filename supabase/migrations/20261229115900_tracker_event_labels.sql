begin;
-- release: maintenance

-- 旧页面直接读取恢复活动和面试标题。旧会话退出后可让这两处 label 留空，由前端投影。
create or replace function public.reopen_tracker_process(
  p_job_id uuid, p_event_id uuid, p_target text, p_date date, p_reason text,
  p_expected_revision bigint, p_expected_archived boolean
) returns public.company language plpgsql security definer set search_path = '' as $$
declare
  job public.company%rowtype;
  prior jsonb;
  ended jsonb;
  stages jsonb;
  rounds jsonb;
begin
  job := private.lock_tracker_workflow(p_job_id);
  job.interview_sub_stages := coalesce(nullif(job.interview_sub_stages,'null'::jsonb),'[]'::jsonb);

  -- 响应丢失后重试已提交的恢复命令只读回现状，同号改意图不能冒充成功。
  select e into prior from jsonb_array_elements(job.activities) e
  where e ->> 'id' = p_event_id::text;
  if found then
    if prior ->> 'type' = 'workflow_resume'
      and prior #>> '{resume_details,target}' = p_target
      and prior #>> '{resume_details,date}' = p_date::text
      and coalesce(prior ->> 'note', '') = coalesce(p_reason, '') then
      return job;
    end if;
    raise exception 'workflow_revision_conflict' using errcode = 'PS409';
  end if;

  if p_expected_revision is distinct from job.workflow_revision
     or p_expected_archived is distinct from coalesce(job.archived, false) then
    raise exception 'workflow_revision_conflict' using errcode = 'PS409';
  end if;

  if job.status <> 'rejected' or p_target not in ('assessment','screen','written','interview')
     or p_target is null or p_event_id is null or p_date is null or length(p_reason) > 1000 then
    raise exception 'invalid_reopen' using errcode = '22023';
  end if;
  select d into ended from jsonb_array_elements(job.stage_details) d where d->>'stage' = 'rejected';
  select coalesce(jsonb_agg(r || '{"is_history":true}'::jsonb order by ord),'[]') into rounds
    from jsonb_array_elements(job.interview_sub_stages) with ordinality e(r,ord);
  if p_target = 'interview' then
    rounds := rounds || jsonb_build_array(jsonb_build_object(
      'id',p_event_id,'label','恢复面试','origin','workflow_resume','status','进行中','start_date',p_date,
      'notes','','order',coalesce((select max((r->>'order')::numeric)+1 from jsonb_array_elements(rounds) r),0)
    ));
  end if;
  select coalesce(jsonb_agg(case
    when d->>'stage' = p_target then d || jsonb_build_object('status','进行中','start_date',p_date)
    when d->>'status' in ('进行中','已拒绝') then d || '{"status":"待处理"}'::jsonb
    else d end order by ord),'[]') into stages
    from jsonb_array_elements(job.stage_details) with ordinality e(d,ord);
  if not exists (select 1 from jsonb_array_elements(stages) d where d->>'stage' = p_target) then
    stages := stages || jsonb_build_array(jsonb_build_object(
      'stage',p_target,'status','进行中','start_date',p_date,'notes',''
    ));
  end if;
  update public.company set status = p_target, archived = false, stage_details = stages,
    interview_sub_stages = rounds, updated_at = now(),
    activities = activities || jsonb_build_array(jsonb_build_object(
      'id',p_event_id,'type','workflow_resume','label','恢复流程','at',now(),'note',p_reason,
      'resume_details',jsonb_build_object(
        'date',p_date,'target',p_target,'ended_detail',ended,'source_stage',ended->'source_stage',
        'history_round_ids',coalesce((
          select jsonb_agg(r->'id' order by ord)
          from jsonb_array_elements(job.interview_sub_stages) with ordinality e(r,ord)
        ),'[]'::jsonb)
      )
    ))
  where id = p_job_id and user_id = job.user_id returning * into strict job;

  return job;
end;
$$;

drop function private.reopen_tracker_process(uuid,uuid,text,date,text);

commit;
