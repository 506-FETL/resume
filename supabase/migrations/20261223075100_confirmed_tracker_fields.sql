begin;

-- 同一张表单的公司归属、岗位资料共同提交。只比较修改的字段，允许其他人同时编辑无关字段。
create function public.write_tracker_fields(
  p_job_id uuid, p_expected jsonb, p_patch jsonb
) returns public.company language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  job public.company%rowtype;
  proposed public.company%rowtype;
  destination uuid;
begin
  if jsonb_typeof(p_patch) is distinct from 'object' or p_patch = '{}'
     or jsonb_typeof(p_expected) is distinct from 'object'
     or p_patch - array['resume_id','position','location','salary','job_url','archived',
                       'contacts','jd_text','source','recruitment_batch','focused_at','tracker_company_id'] <> '{}'
     or p_patch - array(select jsonb_object_keys(p_expected)) <> '{}'
     or p_expected - array(select jsonb_object_keys(p_patch)) <> '{}'
     or (p_patch ? 'contacts' and jsonb_typeof(p_patch -> 'contacts') <> 'array')
     or (p_patch ? 'position' and nullif(btrim(p_patch ->> 'position'), '') is null) then
    raise exception 'invalid_job_fields' using errcode = '22023';
  end if;

  if p_patch ? 'tracker_company_id' then
    destination := (p_patch ->> 'tracker_company_id')::uuid;
    -- 和已有转岗动作保持一致，先按固定顺序锁两家公司，再锁岗位。
    perform 1 from public.tracker_companies
      where user_id = actor and id in ((p_expected ->> 'tracker_company_id')::uuid, destination)
      order by id for update;
  end if;

  job := private.lock_tracker_workflow(p_job_id);

  -- 按数据库字段类型解析原值，区分缺字段与显式清空，并保留时间戳精度。
  if job is distinct from jsonb_populate_record(job, p_expected) then
    raise exception 'job_fields_conflict' using errcode = 'PS409';
  end if;

  if p_patch ? 'tracker_company_id' and destination is distinct from job.tracker_company_id then
    job := public.reassign_tracker_process(p_job_id, destination);
  end if;

  proposed := jsonb_populate_record(job, p_patch);
  if proposed is not distinct from job then return job; end if;

  if proposed.resume_id is distinct from job.resume_id and proposed.resume_id is not null
     and not exists (
       select 1 from public.resume_config where resume_id = proposed.resume_id and user_id = actor
     ) then
    raise exception 'resume_not_found' using errcode = '42501';
  end if;

  update public.company set
    resume_id = proposed.resume_id, position = proposed.position, location = proposed.location,
    salary = proposed.salary, job_url = proposed.job_url, archived = proposed.archived,
    contacts = proposed.contacts, jd_text = proposed.jd_text, source = proposed.source,
    recruitment_batch = proposed.recruitment_batch, focused_at = proposed.focused_at
  where id = p_job_id and user_id = actor returning * into strict job;
  return job;
end;
$$;

revoke all on function public.write_tracker_fields(uuid,jsonb,jsonb),
  public.reassign_tracker_process(uuid,uuid) from public, anon, authenticated;
grant execute on function public.write_tracker_fields(uuid,jsonb,jsonb) to authenticated;
revoke update on public.company from public, anon, authenticated;
revoke update(resume_id,position,location,salary,job_url,archived,contacts,jd_text,source,
  recruitment_batch,updated_at,focused_at) on public.company from public, anon, authenticated;

commit;
