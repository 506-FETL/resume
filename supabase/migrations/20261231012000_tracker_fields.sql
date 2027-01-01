begin;
-- release: maintenance

-- 普通字段按列更新。RLS 限制本人和简历归属，流程触发器负责同公司限制与转岗关系。
drop function public.write_tracker_fields(uuid,jsonb,jsonb),public.reassign_tracker_process(uuid,uuid);
grant update(resume_id,position,location,salary,job_url,archived,contacts,jd_text,source,
  recruitment_batch,focused_at,tracker_company_id) on public.company to authenticated;

create or replace function public.enforce_tracker_process() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  parent public.tracker_companies;
begin
  if tg_op='UPDATE' and new.status is not distinct from old.status and new.tracker_company_id=old.tracker_company_id
     and new.referred_from_job_id is not distinct from old.referred_from_job_id then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.tracker_company_id is distinct from old.tracker_company_id
     and exists (select from public.company where referred_from_job_id = old.id
                  and tracker_company_id <> new.tracker_company_id) then
    raise exception 'referral_company_conflict' using errcode='P0001';
  end if;
  select * into parent from public.tracker_companies
    where id=new.tracker_company_id and user_id=new.user_id;
  if not found then raise exception 'company_not_found' using errcode='42501'; end if;
  new.company := parent.name;
  new.company_logo := parent.logo;
  if parent.process_policy='single_active' and new.status in ('applied','assessment','screen','written','interview') then
    perform public.assert_tracker_company_capacity(parent.id,new.id);
  end if;
  if new.referred_from_job_id is not null and not exists (
    select from public.company where id=new.referred_from_job_id and user_id=new.user_id
      and tracker_company_id=parent.id and id<>new.id
  ) then raise exception 'invalid_referral' using errcode='22023'; end if;
  if new.status='applied' and (tg_op='INSERT' or new.status is distinct from old.status) and not exists (
    select from public.job_submissions where job_id=new.id and is_primary
  ) then raise exception 'submission_required' using errcode='P0001'; end if;
  return new;
end;
$$;

drop function public.reopen_tracker_process(uuid,uuid,text,date,text,bigint,boolean);
create or replace function public.reopen_tracker_process(
  p_job_id uuid, p_target text, p_date date, p_reason text
) returns public.company language plpgsql security definer set search_path = '' as $$
declare
  job public.company%rowtype;
  event_id uuid := gen_random_uuid();
  ended jsonb;
  stages jsonb;
  rounds jsonb;
begin
  job := private.lock_tracker_workflow(p_job_id);
  job.interview_sub_stages := coalesce(nullif(job.interview_sub_stages,'null'::jsonb),'[]'::jsonb);

  if job.status <> 'rejected' or p_target not in ('assessment','screen','written','interview')
     or p_target is null or p_date is null or length(p_reason) > 1000 then
    raise exception 'invalid_reopen' using errcode = '22023';
  end if;
  select d into ended from jsonb_array_elements(job.stage_details) d where d->>'stage' = 'rejected';
  select coalesce(jsonb_agg(r || '{"is_history":true}'::jsonb order by ord),'[]') into rounds
    from jsonb_array_elements(job.interview_sub_stages) with ordinality e(r,ord);
  if p_target = 'interview' then
    rounds := rounds || jsonb_build_array(jsonb_build_object(
      'id',event_id,'label','','origin','workflow_resume','status','进行中','start_date',p_date,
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
      'id',event_id,'type','workflow_resume','label','','at',now(),'note',p_reason,
      'resume_details',jsonb_build_object(
        'date',p_date,'target',p_target,'ended_detail',ended,'source_stage',private.tracker_stage_source(job.status,job.stage_details,job.activities),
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

revoke all on function public.reopen_tracker_process from public,anon,service_role;
grant execute on function public.reopen_tracker_process to authenticated;

commit;
