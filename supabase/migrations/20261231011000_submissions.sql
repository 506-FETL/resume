begin;
-- release: maintenance

drop trigger check_submission_source_revision on public.job_submissions;
drop function private.check_submission_source_revision(),
  public.save_job_submission_material(uuid,uuid,uuid,jsonb,jsonb,boolean,boolean,text);
alter table public.job_submissions drop column request_payload, drop column material_payload;

create function public.save_job_submission_material(
  p_user_id uuid, p_id uuid, p_job_id uuid, p_input jsonb,
  p_material jsonb, p_correct boolean default false, p_reason text default ''
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_job public.company%rowtype;
  v_row public.job_submissions%rowtype;
  v_source jsonb;
  v_binding jsonb;
  v_definition jsonb;
  v_manifest jsonb;
  v_kind text := p_material ->> 'kind';
  v_resume uuid := (p_material ->> 'resumeId')::uuid;
  v_version bigint := (p_material ->> 'versionId')::bigint;
  v_projection_date date;
  v_stages jsonb;
begin
  if p_correct then
    select * into v_row from public.job_submissions
      where id = p_id and user_id = p_user_id and job_id = p_job_id and is_primary for update;
    if not found then raise exception 'submission_not_found' using errcode='42501'; end if;
    if v_row.material_kind = 'pending' or v_kind = 'pending' then
      raise exception 'material_original_missing' using errcode = '22023';
    end if;
  else
    select * into v_job from public.company where id = p_job_id and user_id = p_user_id for update;
    if not found then raise exception 'job_not_found' using errcode = '42501'; end if;
    select * into v_row from public.job_submissions where job_id=p_job_id order by is_primary desc limit 1;
    if found then
      if not v_row.is_primary then raise exception 'submission_needs_resolution' using errcode='23505'; end if;
      raise exception 'submission_already_recorded' using errcode='23505',detail=v_row.id::text;
    end if;
  end if;

  if v_kind = 'platform' then
    if v_version is null then
      select to_jsonb(r) into v_source from public.resume_config r
        where r.resume_id = v_resume and r.user_id = p_user_id;
      v_projection_date := (clock_timestamp() at time zone 'UTC')::date;
    else
      select r.snapshot, r.projection_reference_date into v_source, v_projection_date from public.resume_config_versions r
      join public.resume_config c on c.resume_id = r.resume_id
      where r.id = v_version and r.resume_id = v_resume and r.status = 'frozen'
        and r.user_id = p_user_id and c.user_id = p_user_id;
    end if;
    if v_source is null then raise exception 'resume_not_found' using errcode = '42501'; end if;
    if v_projection_date is null then raise exception 'projection_date_missing' using errcode = '22023'; end if;
    v_binding := coalesce(v_source -> 'templateBinding',v_source -> 'template_binding');
    if v_binding ->> 'source' is distinct from 'official' then
      raise exception 'template_missing' using errcode = '22023';
    end if;
    select content::jsonb into v_definition from public.official_resume_template_versions
    where template_id = v_binding ->> 'templateId' and version = (v_binding ->> 'templateVersion')::integer and published_at is not null;
    if v_definition is null then raise exception 'template_missing' using errcode = '22023'; end if;
    v_manifest := jsonb_build_object('schemaVersion',3,'templateId',v_binding ->> 'templateId','templateVersion',(v_binding ->> 'templateVersion')::integer,'definition',v_definition,'assets',v_definition -> 'assets');
    -- Preserve all body, visibility and appearance fields, without account data.
    select jsonb_object_agg(key,value) into v_source from jsonb_each(v_source)
    where key = any(array['basics','job_intent','application_info','edu_background','work_experience','internship_experience','campus_experience','project_experience','skill_specialty','honors_certificates','self_evaluation','hobbies','order','visibility','type','template_binding','templateBinding','spacing','font','theme']);
  elsif v_kind = 'file' then
    if p_material ->> 'path' not like p_user_id::text || '/' || p_id::text || '/%'
      or not exists (select 1 from storage.objects where bucket_id = 'job-submission-materials' and name = p_material ->> 'path') then
      raise exception 'file_missing' using errcode = '22023';
    end if;
  end if;

  if p_correct then
    -- 同一原件重试不增加更正历史，临时上传的重复文件由 Edge 清理。
    if v_kind = 'file' and v_row.file_hash = p_material->>'hash' and v_row.file_name = p_material->>'name' then
      return public.submission_public_summary(v_row) || '{"unusedUpload":true}'::jsonb;
    end if;
    if v_kind = 'platform' and v_row.resume_id = v_resume and v_row.version_id is not distinct from v_version
      and v_row.snapshot = v_source and v_row.template_manifest = v_manifest then
      return public.submission_public_summary(v_row);
    end if;
      insert into public.job_submission_revisions(user_id,submission_id,reason,before_snapshot)
    values(p_user_id,p_id,nullif(btrim(p_reason),''),to_jsonb(v_row));
    update public.job_submissions set
      material_kind = v_kind, resume_id = v_resume, version_id = v_version,
      projection_reference_date = v_projection_date,
      snapshot = v_source, template_manifest = v_manifest,
      file_path = p_material ->> 'path', file_name = p_material ->> 'name',
      file_mime = p_material ->> 'mime', file_size = (p_material ->> 'size')::integer,
      file_hash = p_material ->> 'hash',
      supplemented_at = clock_timestamp()
    where id = p_id returning * into v_row;
  else
    insert into public.job_submissions(is_primary,id,user_id,job_id,submitted_on,channel,note,jd_text,jd_updated_at,material_kind,resume_id,version_id,projection_reference_date,snapshot,template_manifest,file_path,file_name,file_mime,file_size,file_hash)
    values(true,p_id,p_user_id,p_job_id,(p_input ->> 'submittedOn')::date,p_input ->> 'channel',p_input ->> 'note',v_job.jd_text,v_job.jd_updated_at,v_kind,v_resume,v_version,v_projection_date,v_source,v_manifest,p_material ->> 'path',p_material ->> 'name',p_material ->> 'mime',(p_material ->> 'size')::integer,p_material ->> 'hash')
    returning * into v_row;
    if v_job.status = 'saved' then
      select jsonb_agg(
        coalesce((select d from jsonb_array_elements(coalesce(v_job.stage_details,'[]'::jsonb)) d where d ->> 'stage' = s.stage limit 1),jsonb_build_object('stage',s.stage,'start_date',null,'notes',''))
        || jsonb_build_object('status',case when s.stage = 'applied' then '进行中' when s.stage = 'saved' then '已完成' else '待处理' end)
        order by s.ord) into v_stages
      from unnest(array['saved','applied','assessment','screen','written','interview','offer']) with ordinality s(stage,ord);
      -- 已结束节点的备注和历史轮次都不随首次投递重置。
      v_stages := v_stages || coalesce((
        select jsonb_agg(d order by ord)
        from jsonb_array_elements(v_job.stage_details) with ordinality e(d, ord)
        where d ->> 'stage' = 'rejected'
      ), '[]'::jsonb);
      update public.company set status = 'applied',stage_details = public.tracker_submission_date(v_stages,v_row.submitted_on,'applied'),
        interview_sub_stages = coalesce((select jsonb_agg(
          case when d -> 'is_history' = 'true'::jsonb then d
            else d || '{"status":"待处理"}'::jsonb end order by (d ->> 'order')::numeric) from jsonb_array_elements(coalesce(nullif(v_job.interview_sub_stages,'null'::jsonb),'[]'::jsonb)) d),'[]'::jsonb),
        activities = coalesce(v_job.activities,'[]'::jsonb) || jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'type','status_change','from_stage',v_job.status,'to_stage','applied','label','','at',clock_timestamp())),updated_at = clock_timestamp()
      where id = p_job_id;
    else
      update public.company set stage_details=public.tracker_submission_date(stage_details,v_row.submitted_on,status) where id=p_job_id;
    end if;
  end if;
  return public.submission_public_summary(v_row);
end;
$$;
revoke all on function public.save_job_submission_material from public, anon, authenticated;
grant execute on function public.save_job_submission_material to service_role;

create or replace function public.update_job_submission_details(
  p_user_id uuid,p_id uuid,p_input jsonb,p_reason text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  submission public.job_submissions%rowtype;
begin
  if nullif(btrim(p_reason),'') is not null then
    insert into public.job_submission_revisions(user_id,submission_id,reason,before_snapshot)
    select p_user_id,p_id,p_reason,to_jsonb(s) from public.job_submissions s
      where id = p_id and user_id = p_user_id and is_primary;
  end if;
  update public.job_submissions set
    submitted_on = case when p_input ? 'submittedOn' then (p_input->>'submittedOn')::date else submitted_on end,
    channel = case when p_input ? 'channel' then p_input->>'channel' else channel end,
    note = case when p_input ? 'note' then p_input->>'note' else note end
    where id=p_id and user_id=p_user_id and is_primary returning * into submission;
  if not found then raise exception 'submission_not_found' using errcode='42501'; end if;
  if p_input ? 'submittedOn' then
    update public.company set stage_details = public.tracker_submission_date(stage_details,submission.submitted_on,status)
      where id = submission.job_id and user_id = p_user_id;
  end if;
  return public.submission_public_summary(submission);
end;
$$;

commit;
