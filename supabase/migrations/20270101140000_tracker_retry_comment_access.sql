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
       or job.position is distinct from p_job->>'position'
       or job.location is distinct from coalesce(p_job->>'location','')
       or job.resume_id is distinct from (p_job->>'resume_id')::uuid
       or job.salary is distinct from p_job->>'salary'
       or job.job_url is distinct from p_job->>'job_url'
       or job.status is distinct from coalesce(p_job->>'status','saved')
       or job.stage_details is distinct from coalesce(p_job->'stage_details','[]'::jsonb)
       or job.interview_sub_stages is distinct from coalesce(p_job->'interview_sub_stages','[]'::jsonb)
       or job.jd_text is distinct from p_job->>'jd_text'
       or job.source is distinct from p_job->>'source'
       or job.recruitment_batch is distinct from p_job->>'recruitment_batch'
       or job.referred_from_job_id is distinct from (p_job->>'referred_from_job_id')::uuid then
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

-- 已归档或不属于该会话的评论范围不能继续协作。
create or replace function public.resume_comment_context(
  p_op text, p_access_kind text, p_user_id uuid default null, p_scope_id uuid default null,
  p_resume_id uuid default null, p_version_id bigint default null, p_share_id uuid default null,
  p_release_id uuid default null, p_session_id text default null, p_collaborator_role text default null,
  p_anonymous_id uuid default null, p_anonymous_secret_hash text default null, p_member_lease_id uuid default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor_kind text := case when p_user_id is not null then 'user' end;
  v_actor_id uuid := p_user_id;
  v_owner uuid;
  v_resume uuid;
  v_scope record;
  v_share public.resume_shares%rowtype;
  v_access jsonb;
  v_result jsonb;
  v_body jsonb;
  v_policy jsonb;
  v_write boolean;
begin
  perform public.assert_resume_comment_service_role();

  if p_access_kind = 'owner' then
    if p_scope_id is not null then
      select version_id into p_version_id from public.resume_comment_scopes
      where id = p_scope_id and kind = 'version' and archived_at is null;
    elsif p_resume_id is not null then
      select current_version_id into p_version_id from public.resume_config
      where user_id = p_user_id and resume_id = p_resume_id;
    end if;

    select user_id, resume_id into v_owner, v_resume from public.resume_config_versions
    where id = p_version_id and user_id = p_user_id;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    v_write := true;
  elsif p_access_kind = 'collaborator' then
    select s.owner_user_id, s.resume_id, m.role = 'editor' into v_owner, v_resume, v_write
    from public.resume_comment_collaboration_sessions s
    join public.resume_comment_collaboration_members m using (session_id)
    join public.resume_config_versions v on v.id = p_version_id
      and v.resume_id = s.resume_id and v.user_id = s.owner_user_id
    where s.session_id = p_session_id and s.resume_id = p_resume_id and s.scope_id = p_scope_id
      and m.user_id = p_user_id and m.role = p_collaborator_role and m.member_lease_id = p_member_lease_id
      and s.protocol_version = 2 and m.protocol_version = 2
      and s.revoked_at is null and s.expires_at > now()
      and m.revoked_at is null and m.expires_at > now();
    if not found then raise exception 'unauthorized' using errcode = '42501'; end if;
  elsif p_access_kind = 'share' then
    select id, user_id, resume_id, version_id, current_release_id, password_hash, allow_comments,
      jsonb_build_object('purpose', purpose, 'allow_comments', allow_comments,
        'show_phone', show_phone, 'show_email', show_email)
    into v_share.id, v_owner, v_resume, v_share.version_id, v_share.current_release_id,
      v_share.password_hash, v_write, v_policy
    from public.resume_shares where id = p_share_id and is_active and archived_at is null
      and (expires_at is null or expires_at > now());
    if not found then raise exception 'share_unavailable' using errcode = 'P0404'; end if;

    if v_share.current_release_id is distinct from p_release_id or v_share.version_id is distinct from p_version_id
      or not exists (select from public.resume_share_releases where id = p_release_id and share_id = p_share_id)
      or not exists (select from public.resume_config_versions where id = p_version_id
        and resume_id = v_resume and user_id = v_owner) then
      raise exception 'stale_release' using errcode = 'P0409';
    end if;

    if p_user_id is null and (p_anonymous_id is not null or p_anonymous_secret_hash is not null) then
      select id into v_actor_id from public.resume_comment_anonymous_identities
      where id = p_anonymous_id and version_id = p_version_id
        and secret_hash = p_anonymous_secret_hash and revoked_at is null;
      if not found then raise exception 'unauthorized' using errcode = '42501'; end if;
      v_actor_kind := 'anonymous';
    end if;
  else
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  select id, kind, owner_user_id, resume_id, version_id, document_hash, document_revision,
    projection_reference_date, next_event_seq, archived_at into v_scope
  from public.resume_comment_scopes where kind = 'version' and version_id = p_version_id and archived_at is null;

  if not found and p_access_kind in ('owner','share') then
    -- 仅首次创建范围才读取整份快照。
    return (select jsonb_build_object('status','scope_missing',
      'access',jsonb_build_object('kind',p_access_kind,'sharePasswordHash',v_share.password_hash),
      'repair',jsonb_build_object('ownerUserId',v_owner,'versionId',p_version_id,'resumeId',v_resume,
        'snapshot',snapshot,'projectionReferenceDate',projection_reference_date,'documentRevision',document_revision))
      from public.resume_config_versions where id = p_version_id);
  end if;
  if v_scope.owner_user_id is distinct from v_owner or v_scope.resume_id is distinct from v_resume
    or (p_scope_id is not null and v_scope.id is distinct from p_scope_id) then
    if p_access_kind = 'share' then raise exception 'stale_release' using errcode = 'P0409'; end if;
    if p_access_kind = 'collaborator' then raise exception 'unauthorized' using errcode = '42501'; end if;
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  v_access := jsonb_build_object('kind',p_access_kind,'userId',p_user_id,
    'actorKind',v_actor_kind,'actorId',v_actor_id,'actorKey',v_actor_kind || ':' || v_actor_id,
    'canWrite',v_write,'canManageAll',p_access_kind = 'owner',
    'scopeId',v_scope.id,'versionId',p_version_id,'ownerUserId',v_owner,
    'shareId',v_share.id,'releaseId',v_share.current_release_id,'sharePasswordHash',v_share.password_hash);
  if p_op = 'bootstrap_scope' then
    v_result := private.build_resume_comment_bootstrap_v1(v_access);
  else
    v_result := jsonb_build_object('status','ok','access',v_access,'scope',to_jsonb(v_scope));
  end if;


  IF p_op = 'sync_working_document' THEN
    IF p_access_kind <> 'owner' THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'unauthorized';
    END IF;
    SELECT jsonb_object_agg(key, value) INTO v_body
    FROM public.resume_config c, LATERAL jsonb_each(to_jsonb(c))
    WHERE c.resume_id=v_scope.resume_id AND c.user_id=p_user_id AND c.current_version_id=v_scope.version_id
      AND key IN ('updated_at','type','basics','job_intent','application_info','edu_background',
        'work_experience','internship_experience','campus_experience','project_experience',
        'skill_specialty','honors_certificates','self_evaluation','hobbies','order','visibility',
        'spacing','font','theme','template_binding');
    IF v_body IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'not_found';
    END IF;
    RETURN v_result || jsonb_build_object('working', jsonb_build_object(
      'snapshot', v_body, 'threads', (
        SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'anchor',anchor)), '[]'::jsonb)
        FROM public.resume_comment_threads WHERE scope_id=v_scope.id AND anchor_status='anchored'
          AND deleted_at IS NULL AND resolved_at IS NULL
      )
    ));
  END IF;

  IF p_access_kind = 'share' THEN
    -- 普通分享只需节点摘要排除失联引用。脱敏或新建选区时才需要校验原文。
    IF p_op NOT IN ('create_anonymous_identity','mark_read','mark_thread_read') THEN
      IF p_op IN ('create_thread','relink_anchor') OR v_policy->>'purpose'='showcase'
         OR v_policy->>'show_phone'='false' OR v_policy->>'show_email'='false' THEN
        SELECT anchor_document INTO v_body FROM public.resume_comment_scopes WHERE id=v_scope.id;
      ELSIF p_op = 'bootstrap_scope' THEN
        v_body := v_result #> '{bootstrap,scope,anchor_document}';
      ELSE
        SELECT jsonb_build_object('nodes', coalesce(jsonb_agg(jsonb_build_object(
            'nodeKey', n->>'nodeKey','nodeTextHash',n->>'nodeTextHash')), '[]'::jsonb))
        INTO v_body FROM public.resume_comment_scopes s,
          LATERAL jsonb_array_elements(s.anchor_document->'nodes') AS n WHERE s.id=v_scope.id;
      END IF;
    END IF;
    RETURN v_result || jsonb_build_object('policy', v_policy, 'document', v_body);
  END IF;
  RETURN v_result;
END;
$$;

drop view if exists public.dashboard_job_summaries;

commit;
