begin;
-- release: maintenance

-- 只有第二版会话可用。成员仍须持有本次加入的凭据。
drop function public.claim_resume_comment_collaboration_session_v2(text,uuid,uuid,uuid,text,timestamptz,smallint);
drop function public.claim_resume_comment_collaboration_member_v2(text,uuid,uuid,uuid,smallint);
drop function public.release_resume_comment_collaboration_member_v2(text,uuid,uuid,uuid,smallint);

CREATE FUNCTION public.claim_resume_comment_collaboration_session_v2(
  p_session_id text, p_resume_id uuid, p_scope_id uuid, p_owner_user_id uuid,
  p_default_role text, p_expires_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  s public.resume_comment_collaboration_sessions%ROWTYPE;
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  IF p_expires_at IS NULL OR p_expires_at <= now()
     OR p_default_role IS NULL OR p_default_role NOT IN ('editor', 'viewer') THEN
    RAISE EXCEPTION 'invalid_collaboration_claim' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.resume_comment_collaboration_sessions (
    session_id, resume_id, scope_id, owner_user_id, default_role, expires_at
  )
  SELECT p_session_id, p_resume_id, id, p_owner_user_id, p_default_role, p_expires_at
  FROM public.resume_comment_scopes
  WHERE id = p_scope_id AND owner_user_id = p_owner_user_id
    AND resume_id = p_resume_id AND kind = 'version' AND archived_at IS NULL
  ON CONFLICT (session_id) DO NOTHING
  RETURNING * INTO s;

  IF NOT FOUND THEN
    SELECT * INTO s FROM public.resume_comment_collaboration_sessions
    WHERE session_id = p_session_id AND owner_user_id = p_owner_user_id
      AND resume_id = p_resume_id AND protocol_version = 2;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'collaboration_session_conflict' USING ERRCODE = 'P0409';
    END IF;
    IF s.revoked_at IS NOT NULL OR s.expires_at <= now() THEN
      RAISE EXCEPTION 'session_id_retired' USING ERRCODE = 'P0409';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'sessionId', s.session_id, 'resumeId', s.resume_id, 'scopeId', s.scope_id,
    'ownerUserId', s.owner_user_id,
    'defaultRole', s.default_role, 'expiresAt', s.expires_at
  );
END;
$$;

CREATE FUNCTION public.claim_resume_comment_collaboration_member_v2(
  p_session_id text, p_resume_id uuid, p_user_id uuid, p_member_lease_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  session_scope record;
  member public.resume_comment_collaboration_members%ROWTYPE;
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  IF p_member_lease_id IS NULL THEN
    RAISE EXCEPTION 'invalid_member_claim' USING ERRCODE = '22023';
  END IF;

  SELECT s.scope_id, s.owner_user_id, s.default_role, c.version_id,
    s.expires_at
  INTO session_scope
  FROM public.resume_comment_collaboration_sessions s
  JOIN public.resume_comment_scopes c ON c.id = s.scope_id
  WHERE s.session_id = p_session_id AND s.resume_id = p_resume_id
    AND s.protocol_version = 2 AND s.revoked_at IS NULL AND s.expires_at > now()
    AND c.kind = 'version' AND c.archived_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;
  IF session_scope.owner_user_id = p_user_id THEN
    RAISE EXCEPTION 'owner_must_host' USING ERRCODE = 'P0409';
  END IF;

  INSERT INTO public.resume_comment_collaboration_members (
    session_id, user_id, member_lease_id, role, expires_at
  ) VALUES (
    p_session_id, p_user_id, p_member_lease_id, session_scope.default_role, session_scope.expires_at
  )
  ON CONFLICT (session_id, user_id) DO UPDATE SET
    member_lease_id = EXCLUDED.member_lease_id, role = EXCLUDED.role,
    expires_at = EXCLUDED.expires_at, revoked_at = NULL, last_seen_at = now()
  RETURNING * INTO member;

  RETURN jsonb_build_object(
    'sessionId', member.session_id, 'userId', member.user_id,
    'memberLeaseId', member.member_lease_id,
    'role', member.role, 'expiresAt', member.expires_at, 'revokedAt', NULL,
    'ownerUserId', session_scope.owner_user_id, 'scopeId', session_scope.scope_id,
    'versionId', session_scope.version_id
  );
END;
$$;

CREATE FUNCTION public.release_resume_comment_collaboration_member_v2(
  p_session_id text, p_resume_id uuid, p_user_id uuid, p_member_lease_id uuid
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  UPDATE public.resume_comment_collaboration_members m
  SET revoked_at = coalesce(m.revoked_at, now())
  FROM public.resume_comment_collaboration_sessions s
  WHERE s.session_id = p_session_id AND s.resume_id = p_resume_id
    AND m.session_id = s.session_id AND m.user_id = p_user_id
    AND m.member_lease_id = p_member_lease_id AND m.protocol_version = 2;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_resume_comment_collaboration_session_v2(
  p_session_id text, p_resume_id uuid, p_owner_user_id uuid
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  UPDATE public.resume_comment_collaboration_sessions
  SET revoked_at = coalesce(revoked_at, now())
  WHERE session_id = p_session_id AND resume_id = p_resume_id AND owner_user_id = p_owner_user_id;
  RETURN FOUND OR NOT EXISTS (
    SELECT FROM public.resume_comment_collaboration_sessions WHERE session_id = p_session_id
  );
END;
$$;

-- 房主、成员和访客在同一次读取中确定版本和访问权。
drop function public.resume_comment_context(text,text,uuid,uuid,uuid,bigint,uuid,uuid,text,text,text,uuid,text,uuid);
drop function private.resolve_resume_comment_bootstrap_access_v1(text,uuid,uuid,uuid,bigint,uuid,uuid,text,text,text,uuid,text);
drop function private.assert_resume_comment_collaboration_lease_v1(text,uuid,uuid,uuid,text,smallint,uuid);

create function public.resume_comment_context(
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

revoke all on function
  public.claim_resume_comment_collaboration_session_v2(text,uuid,uuid,uuid,text,timestamptz),
  public.claim_resume_comment_collaboration_member_v2(text,uuid,uuid,uuid),
  public.release_resume_comment_collaboration_member_v2(text,uuid,uuid,uuid),
  public.resume_comment_context(text,text,uuid,uuid,uuid,bigint,uuid,uuid,text,text,uuid,text,uuid)
  from public, anon, authenticated;
grant execute on function
  public.claim_resume_comment_collaboration_session_v2(text,uuid,uuid,uuid,text,timestamptz),
  public.claim_resume_comment_collaboration_member_v2(text,uuid,uuid,uuid),
  public.release_resume_comment_collaboration_member_v2(text,uuid,uuid,uuid),
  public.resume_comment_context(text,text,uuid,uuid,uuid,bigint,uuid,uuid,text,text,uuid,text,uuid)
  to service_role;

commit;
