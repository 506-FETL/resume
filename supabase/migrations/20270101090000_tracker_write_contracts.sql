begin;
-- release: maintenance

-- 同一次新增和重试共用岗位编号。在新建公司之前先核对之前的结果。
create or replace function public.create_tracker_process(p_job jsonb)
returns public.company language plpgsql security definer set search_path='' as $$
declare
  account uuid := auth.uid();
  job_id uuid := (p_job->>'id')::uuid;
  parent uuid := (p_job->>'tracker_company_id')::uuid;
  job public.company;
begin
  if account is null then raise exception 'unauthorized' using errcode='42501'; end if;
  if job_id is null or nullif(btrim(p_job->>'position'),'') is null
     or nullif(btrim(p_job->>'company'),'') is null then
    raise exception 'invalid_job_fields' using errcode='22023';
  end if;

  select * into job from public.company where id=job_id and user_id=account;
  if found then
    if (parent is null and job.company<>btrim(p_job->>'company'))
       or (parent is not null and parent<>job.tracker_company_id)
       or not to_jsonb(job) @> (p_job - array['company','company_logo','tracker_company_id']) then
      raise exception 'job_creation_conflict' using errcode='PS409';
    end if;
    return job;
  end if;

  if p_job->>'resume_id' is not null and not exists (
    select from public.resume_config where resume_id=(p_job->>'resume_id')::uuid and user_id=account
  ) then raise exception 'resume_not_found' using errcode='42501'; end if;
  if parent is null then
    insert into public.tracker_companies(user_id,name,logo)
      values(account,btrim(p_job->>'company'),p_job->>'company_logo') returning id into parent;
  else
    perform from public.tracker_companies where id=parent and user_id=account for update;
    if not found then raise exception 'company_not_found' using errcode='42501'; end if;
  end if;

  -- enforce_tracker_process 在写入时核对公司规则、转岗来源，并填入公司名称和标志。
  insert into public.company(id,user_id,tracker_company_id,position,location,resume_id,salary,job_url,status,
    stage_details,interview_sub_stages,activities,contacts,jd_text,source,recruitment_batch,referred_from_job_id)
  values(job_id,account,parent,p_job->>'position',coalesce(p_job->>'location',''),
    (p_job->>'resume_id')::uuid,p_job->>'salary',p_job->>'job_url',coalesce(p_job->>'status','saved'),
    coalesce(p_job->'stage_details','[]'),coalesce(p_job->'interview_sub_stages','[]'),'[]','[]',
    p_job->>'jd_text',p_job->>'source',p_job->>'recruitment_batch',(p_job->>'referred_from_job_id')::uuid)
  returning * into job;
  return job;
end;
$$;

drop function public.update_tracker_company_policy(uuid,text);
create function public.update_tracker_company_policy(p_company_id uuid,p_policy text,p_expected text)
returns public.tracker_companies language plpgsql security definer set search_path='' as $$
declare
  company public.tracker_companies;
begin
  select * into company from public.tracker_companies
    where id=p_company_id and user_id=auth.uid() for update;
  if not found then raise exception 'company_not_found' using errcode='42501'; end if;
  if company.process_policy=p_policy then return company; end if;
  if company.process_policy is distinct from p_expected then
    raise exception 'company_policy_conflict' using errcode='PS409';
  end if;
  update public.tracker_companies set process_policy=p_policy,updated_at=now()
    where id=p_company_id returning * into company;
  return company;
end;
$$;
revoke all on function public.update_tracker_company_policy(uuid,text,text) from public,anon,authenticated;
grant execute on function public.update_tracker_company_policy(uuid,text,text) to authenticated;

-- 只核对本次更正的字段。断线后重试同一修改时，不再追加历史。
create or replace function public.update_job_submission_details(
  p_user_id uuid,p_id uuid,p_input jsonb,p_reason text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  submission public.job_submissions;
  saved jsonb;
  patch jsonb := p_input - 'expected';
  expected jsonb := p_input->'expected';
begin
  select * into submission from public.job_submissions
    where id=p_id and user_id=p_user_id for update;
  if not found then raise exception 'submission_not_found' using errcode='42501'; end if;
  saved := jsonb_build_object('submittedOn',submission.submitted_on,'channel',submission.channel,'note',submission.note);
  if saved @> patch then return public.submission_public_summary(submission); end if;
  if not coalesce(saved @> expected and expected ?& array(select jsonb_object_keys(patch)), false) then
    raise exception 'submission_details_conflict' using errcode='PS409';
  end if;

  if nullif(btrim(p_reason),'') is not null then
    insert into public.job_submission_revisions(user_id,submission_id,reason,before_snapshot)
      values(p_user_id,p_id,p_reason,to_jsonb(submission));
  end if;
  update public.job_submissions set
    submitted_on = case when patch ? 'submittedOn' then (patch->>'submittedOn')::date else submitted_on end,
    channel = case when patch ? 'channel' then patch->>'channel' else channel end,
    note = case when patch ? 'note' then patch->>'note' else note end
    where id=p_id and user_id=p_user_id returning * into submission;
  if patch ? 'submittedOn' then
    update public.company set stage_details=public.tracker_submission_date(stage_details,submission.submitted_on,status)
      where id=submission.job_id and user_id=p_user_id;
  end if;
  return public.submission_public_summary(submission);
end;
$$;
commit;
