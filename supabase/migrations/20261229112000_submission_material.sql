begin;
-- release: maintenance

alter table public.job_submission_revisions alter column reason drop not null;

create or replace function public.save_job_submission_material(
  p_user_id uuid, p_id uuid, p_job_id uuid, p_input jsonb,
  p_material jsonb, p_supplement boolean default false, p_replace boolean default false, p_reason text default ''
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
  v_existing uuid;
  v_source_updated_at timestamptz;
  v_changed boolean;
  v_expected_revision jsonb := p_input -> 'expectedWorkflowRevision';
begin
  -- 修订是首次执行的前置条件，不改变同号重试的内容身份和历史请求格式。
  if not p_supplement then p_input := p_input - 'expectedWorkflowRevision'; end if;
  if p_user_id is null or p_id is null or p_job_id is null
    or p_supplement is null or p_replace is null
    or jsonb_typeof(p_input) is distinct from 'object'
    or jsonb_typeof(p_material) is distinct from 'object' or v_kind is null
    or v_kind not in ('pending','platform','file')
    or (v_kind = 'platform' and v_resume is null)
    or (v_kind <> 'platform' and (v_resume is not null or v_version is not null))
    or (p_replace and not p_supplement)
    or (p_supplement and (not p_replace or v_kind = 'pending'
      or not (p_input ? 'expectedSupplementedAt') or length(p_reason) > 1000)) then
    raise exception 'invalid_submission' using errcode = '22023';
  end if;
  -- 只有首次投递会推进岗位。更换原件只锁自己的投递记录。
  if not p_supplement then
    perform 1 from public.tracker_companies where id=(select tracker_company_id from public.company where id=p_job_id and user_id=p_user_id) for update;
    select * into v_job from public.company where id = p_job_id and user_id = p_user_id for update;
    if not found then raise exception 'job_not_found' using errcode = '42501'; end if;
  end if;
  select * into v_row from public.job_submissions where id = p_id and user_id = p_user_id and job_id = p_job_id for update;
  if found then
    if not v_row.is_primary then raise exception 'submission_needs_resolution' using errcode='23505'; end if;
    if not p_supplement then
      if v_row.request_payload is distinct from jsonb_build_object('input',p_input,'material',p_material - 'path') then
        raise exception 'request_conflict' using errcode = '23505';
      end if;
      return public.submission_public_summary(v_row);
    end if;
    if v_row.material_kind = 'pending' then
      raise exception 'material_original_missing' using errcode = '22023';
    end if;

  elsif p_supplement then
    raise exception 'submission_not_found' using errcode = '42501';
  elsif exists(select 1 from public.job_submissions where job_id=p_job_id) then
    select id into v_existing from public.job_submissions where job_id=p_job_id and is_primary;
    if found then
      raise exception 'submission_already_recorded' using errcode='23505',detail=v_existing::text;
    end if;
    raise exception 'submission_needs_resolution' using errcode='23505';
  end if;

  if not p_supplement and v_expected_revision is distinct from to_jsonb(v_job.workflow_revision) then
    raise exception 'workflow_revision_conflict' using errcode = 'PS409';
  end if;

  if v_kind = 'platform' then
    if v_version is null then
      select to_jsonb(r), r.updated_at into v_source, v_source_updated_at
      from public.resume_config r
      where r.resume_id = v_resume and r.user_id = p_user_id for share;
      if p_supplement and found and (
        v_source_updated_at is null
        or v_source_updated_at is distinct from (p_input ->> 'sourceUpdatedAt')::timestamptz
      ) then
        raise exception 'material_source_changed' using errcode = '23505';
      end if;
      v_projection_date := (clock_timestamp() at time zone 'UTC')::date;
    else
      select r.snapshot, r.projection_reference_date into v_source, v_projection_date from public.resume_config_versions r
      join public.resume_config c on c.resume_id = r.resume_id
      where r.id = v_version and r.resume_id = v_resume and r.status = 'frozen'
        and r.user_id = p_user_id and c.user_id = p_user_id for share of r,c;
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

  if p_supplement then
    -- 相同简历 ID 的当前稿可能已经改过。忽略保存时间、显示名称、重新上传路径
    -- 和跨日重算的参考日期，只比较实际来源、留档内容及其模板。
    v_changed := v_row.material_kind <> v_kind or case v_kind
      when 'platform' then
        v_row.resume_id is distinct from v_resume
        or v_row.version_id is distinct from v_version
        or v_row.snapshot is distinct from v_source
        or v_row.template_manifest is distinct from v_manifest
      when 'file' then
        v_row.material_payload is distinct from (p_material - 'path')
    end;

    if v_changed then
      if v_row.supplemented_at is distinct from (p_input ->> 'expectedSupplementedAt')::timestamptz then
        raise exception 'material_correction_stale' using errcode = '23505';
      end if;
      -- 历史原件仍可下载；未变化的重试不写修订，也不替换文件路径。
      insert into public.job_submission_revisions(user_id,submission_id,reason,before_snapshot)
      values(p_user_id,p_id,nullif(btrim(p_reason),''),to_jsonb(v_row));
      update public.job_submissions set
        material_kind = v_kind, resume_id = v_resume, version_id = v_version,
        projection_reference_date = v_projection_date,
        snapshot = v_source, template_manifest = v_manifest,
        file_path = p_material ->> 'path', file_name = p_material ->> 'name',
        file_mime = p_material ->> 'mime', file_size = (p_material ->> 'size')::integer,
        file_hash = p_material ->> 'hash', material_payload = p_material - 'path',
        supplemented_at = clock_timestamp()
      where id = p_id returning * into v_row;
    end if;

  else
    insert into public.job_submissions(is_primary,id,user_id,job_id,submitted_on,channel,note,jd_text,jd_updated_at,material_kind,resume_id,version_id,projection_reference_date,snapshot,template_manifest,file_path,file_name,file_mime,file_size,file_hash,request_payload,material_payload)
    values(true,p_id,p_user_id,p_job_id,(p_input ->> 'submittedOn')::date,p_input ->> 'channel',p_input ->> 'note',v_job.jd_text,v_job.jd_updated_at,v_kind,v_resume,v_version,v_projection_date,v_source,v_manifest,p_material ->> 'path',p_material ->> 'name',p_material ->> 'mime',(p_material ->> 'size')::integer,p_material ->> 'hash',jsonb_build_object('input',p_input,'material',p_material - 'path'),p_material - 'path')
    returning * into v_row;
    if v_job.status = 'saved' then
      select jsonb_agg(
        coalesce((select d from jsonb_array_elements(coalesce(v_job.stage_details,'[]'::jsonb)) d where d ->> 'stage' = s.stage limit 1),jsonb_build_object('stage',s.stage,'start_date',null,'notes',''))
        || jsonb_build_object('status',case when s.stage = 'applied' then '进行中' when s.stage = 'saved' then '已完成' else '待处理' end)
        || case when s.stage = 'applied' then jsonb_build_object('start_date',coalesce((select d ->> 'start_date' from jsonb_array_elements(coalesce(v_job.stage_details,'[]'::jsonb)) d where d ->> 'stage' = 'applied' limit 1),p_input ->> 'submittedOn')) else '{}'::jsonb end
        order by s.ord) into v_stages
      from unnest(array['saved','applied','assessment','screen','written','interview','offer']) with ordinality s(stage,ord);
      -- 已结束节点的备注和历史轮次都不随首次投递重置。
      v_stages := v_stages || coalesce((
        select jsonb_agg(d order by ord)
        from jsonb_array_elements(v_job.stage_details) with ordinality e(d, ord)
        where d ->> 'stage' = 'rejected'
      ), '[]'::jsonb);
      update public.company set status = 'applied',stage_details = v_stages,
        interview_sub_stages = coalesce((select jsonb_agg(
          case when d -> 'is_history' = 'true'::jsonb then d
            else d || '{"status":"待处理"}'::jsonb end order by (d ->> 'order')::numeric) from jsonb_array_elements(coalesce(nullif(v_job.interview_sub_stages,'null'::jsonb),'[]'::jsonb)) d),'[]'::jsonb),
        -- 待旧页面退出后可清空 label，由 from_stage 和 to_stage 投影标题。
        activities = coalesce(v_job.activities,'[]'::jsonb) || jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'type','status_change','from_stage',v_job.status,'to_stage','applied','label','推进到「已投递」','at',clock_timestamp())),updated_at = clock_timestamp()
      where id = p_job_id;
    else
      update public.company set stage_details=stage_details where id=p_job_id;
    end if;
  end if;
  -- 仅旧页面还检查操作号。旧会话退出后可移除该字段，不再创建任何操作回执。
  if p_supplement and p_input ? 'operationId' then
    return public.submission_public_summary(v_row)
      || jsonb_build_object('correctionOperationId',p_input->'operationId');
  end if;
  return public.submission_public_summary(v_row);
end;
$$;

create or replace function public.update_job_submission_details(
  p_user_id uuid,p_id uuid,p_input jsonb,p_reason text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  submission public.job_submissions%rowtype;
  expected jsonb := p_input->'expected';
  original jsonb;
  corrected jsonb;
  field text;
begin
  if jsonb_typeof(expected) is distinct from 'object'
     or not (expected ?& array['submittedOn','channel','note'])
     or not (p_input ?& array['submittedOn','channel','note'])
     or length(p_reason) > 1000 then
    raise exception 'submission_details_changed' using errcode = 'PS409';
  end if;

  -- 只有改日期才会刷新岗位流程，和删除同样先锁岗位再锁投递。
  if p_input->'submittedOn' is distinct from expected->'submittedOn' then
    perform 1 from public.company c join public.job_submissions s on s.job_id = c.id
      where s.id = p_id and s.user_id = p_user_id and c.user_id = p_user_id for update of c;
  end if;
  select * into submission from public.job_submissions
  where id = p_id and user_id = p_user_id and is_primary for update;
  if not found then raise exception 'submission_not_found' using errcode = '42501'; end if;

  original := jsonb_build_object('submittedOn',submission.submitted_on,'channel',submission.channel,'note',submission.note);
  corrected := original;
  foreach field in array array['submittedOn','channel','note'] loop
    if p_input->field is not distinct from expected->field then continue; end if;
    if original->field is distinct from expected->field
       and original->field is distinct from p_input->field then
      raise exception 'submission_details_changed' using errcode = 'PS409';
    end if;
    corrected := jsonb_set(corrected, array[field], p_input->field);
  end loop;
  if corrected = original then return public.submission_public_summary(submission); end if;

  if nullif(btrim(p_reason),'') is not null then
    insert into public.job_submission_revisions(user_id,submission_id,reason,before_snapshot)
    values(p_user_id,p_id,p_reason,to_jsonb(submission));
  end if;
  update public.job_submissions set submitted_on = (corrected->>'submittedOn')::date,
    channel = corrected->>'channel', note = corrected->>'note'
  where id = p_id returning * into submission;
  if original->'submittedOn' is distinct from corrected->'submittedOn' then
    update public.company set stage_details = stage_details, updated_at = clock_timestamp()
      where id = submission.job_id and user_id = p_user_id;
  end if;
  return public.submission_public_summary(submission);
end;
$$;

-- 已有修订和附件原件继续可查。旧回执若有数据，转入私有归档以便升级时核对。
revoke all on public.job_submission_correction_receipts from public, anon, authenticated, service_role;
do $retire$
begin
  if exists (select 1 from public.job_submission_correction_receipts) then
    alter table public.job_submission_correction_receipts set schema private;
    alter table private.job_submission_correction_receipts rename to retired_submission_corrections;
  else
    drop table public.job_submission_correction_receipts;
  end if;
end
$retire$;

commit;
