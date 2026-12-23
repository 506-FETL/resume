BEGIN;

-- 只有同时核对文档修订号的写入才能创建或修复评论范围。
DROP FUNCTION public.ensure_resume_version_comment_scope(uuid, bigint, jsonb, text, date);

-- 权限响应仅投影 Edge 需要的字段。正文锚点仍由初始化与写入事务按需读取。
CREATE OR REPLACE FUNCTION public.resolve_resume_comment_access_v2(
  p_protocol_version integer,
  p_access_kind text,
  p_user_id uuid DEFAULT NULL,
  p_scope_id uuid DEFAULT NULL,
  p_resume_id uuid DEFAULT NULL,
  p_version_id bigint DEFAULT NULL,
  p_share_id uuid DEFAULT NULL,
  p_release_id uuid DEFAULT NULL,
  p_password_generation text DEFAULT NULL,
  p_session_id text DEFAULT NULL,
  p_collaborator_role text DEFAULT NULL,
  p_anonymous_id uuid DEFAULT NULL,
  p_anonymous_secret_hash text DEFAULT NULL,
  p_collaboration_protocol_version smallint DEFAULT NULL,
  p_member_lease_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_access jsonb;
  v_scope record;
  v_owner_locator_count integer;
BEGIN
  PERFORM public.assert_resume_comment_service_role();

  IF p_protocol_version IS DISTINCT FROM 1
    OR p_access_kind IS NULL
    OR p_access_kind NOT IN ('owner', 'collaborator', 'share') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'unauthorized';
  END IF;

  IF p_access_kind = 'owner' THEN
    v_owner_locator_count :=
      CASE WHEN p_scope_id IS NULL THEN 0 ELSE 1 END
      + CASE WHEN p_resume_id IS NULL THEN 0 ELSE 1 END
      + CASE WHEN p_version_id IS NULL THEN 0 ELSE 1 END;
    IF p_user_id IS NULL
      OR v_owner_locator_count <> 1
      OR (p_version_id IS NOT NULL AND p_version_id <= 0)
      OR p_share_id IS NOT NULL
      OR p_release_id IS NOT NULL
      OR p_password_generation IS NOT NULL
      OR p_session_id IS NOT NULL
      OR p_collaborator_role IS NOT NULL
      OR p_anonymous_id IS NOT NULL
      OR p_anonymous_secret_hash IS NOT NULL
      OR p_collaboration_protocol_version IS NOT NULL
      OR p_member_lease_id IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'unauthorized';
    END IF;
  ELSIF p_access_kind = 'collaborator' THEN
    IF p_user_id IS NULL
      OR p_scope_id IS NULL
      OR p_resume_id IS NULL
      OR p_version_id IS NULL
      OR p_version_id <= 0
      OR p_session_id IS NULL
      OR p_session_id !~ '^[0-9A-Za-z_-]{16,64}$'
      OR p_collaborator_role IS NULL
      OR p_collaborator_role NOT IN ('editor', 'viewer')
      OR p_share_id IS NOT NULL
      OR p_release_id IS NOT NULL
      OR p_password_generation IS NOT NULL
      OR p_anonymous_id IS NOT NULL
      OR p_anonymous_secret_hash IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'unauthorized';
    END IF;
    PERFORM private.assert_resume_comment_collaboration_lease_v1(
      p_session_id,
      p_resume_id,
      p_scope_id,
      p_user_id,
      p_collaborator_role,
      p_collaboration_protocol_version,
      p_member_lease_id
    );
  ELSE
    IF p_scope_id IS NULL
      OR p_version_id IS NULL
      OR p_version_id <= 0
      OR p_share_id IS NULL
      OR p_release_id IS NULL
      OR p_password_generation IS NULL
      OR pg_catalog.btrim(p_password_generation) = ''
      OR p_resume_id IS NOT NULL
      OR p_session_id IS NOT NULL
      OR p_collaborator_role IS NOT NULL
      OR p_collaboration_protocol_version IS NOT NULL
      OR p_member_lease_id IS NOT NULL
      OR (
        p_user_id IS NULL
        AND (p_anonymous_id IS NULL) <> (p_anonymous_secret_hash IS NULL)
      )
      OR (
        p_user_id IS NULL
        AND p_anonymous_secret_hash IS NOT NULL
        AND pg_catalog.char_length(p_anonymous_secret_hash) NOT BETWEEN 32 AND 256
      ) THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'unauthorized';
    END IF;
  END IF;

  v_access := private.resolve_resume_comment_bootstrap_access_v1(
    p_access_kind,
    p_user_id,
    p_scope_id,
    p_resume_id,
    p_version_id,
    p_share_id,
    p_release_id,
    p_password_generation,
    p_session_id,
    p_collaborator_role,
    p_anonymous_id,
    p_anonymous_secret_hash
  );

  IF v_access ->> 'status' = 'scope_missing' THEN
    RETURN v_access;
  END IF;

  SELECT scopes.id, scopes.kind, scopes.owner_user_id, scopes.resume_id,
         scopes.version_id, scopes.document_hash, scopes.document_revision,
         scopes.projection_reference_date, scopes.next_event_seq, scopes.archived_at
  INTO v_scope
  FROM public.resume_comment_scopes AS scopes
  WHERE scopes.id = (v_access ->> 'scopeId')::uuid
    AND scopes.kind = 'version'
    AND scopes.version_id = (v_access ->> 'versionId')::bigint
    AND scopes.archived_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'not_found';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'protocolVersion', 1,
    'status', 'ok',
    'access', v_access,
    'scope', pg_catalog.to_jsonb(v_scope)
  );
EXCEPTION
  WHEN SQLSTATE '42501' THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'unauthorized';
  WHEN SQLSTATE 'P0002' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'not_found';
  WHEN SQLSTATE 'P0404' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0404', MESSAGE = 'share_unavailable';
  WHEN SQLSTATE 'P0403' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0403', MESSAGE = 'comments_disabled';
  WHEN SQLSTATE 'P0409' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0409', MESSAGE = 'stale_release';
  WHEN OTHERS THEN
    RAISE EXCEPTION USING ERRCODE = 'XX000', MESSAGE = 'unexpected';
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_resume_comment_access_v2(
  integer, text, uuid, uuid, uuid, bigint, uuid, uuid, text, text, text, uuid, text, smallint, uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_resume_comment_access_v2(
  integer, text, uuid, uuid, uuid, bigint, uuid, uuid, text, text, text, uuid, text, smallint, uuid
) TO service_role;

DROP FUNCTION public.resolve_resume_comment_access_v1(
  integer, text, uuid, uuid, uuid, bigint, uuid, uuid, text, text, text, uuid, text, smallint, uuid
);

ALTER TABLE public.resume_comment_collaboration_sessions
  ALTER COLUMN protocol_version SET DEFAULT 2;
ALTER TABLE public.resume_comment_collaboration_members
  ALTER COLUMN protocol_version SET DEFAULT 2;

DROP FUNCTION public.claim_resume_comment_collaboration_session_v2(
  text, uuid, uuid, uuid, text, timestamptz, smallint, boolean
);

CREATE OR REPLACE FUNCTION public.claim_resume_comment_collaboration_session_v2(
  p_session_id text,
  p_resume_id uuid,
  p_scope_id uuid,
  p_owner_user_id uuid,
  p_default_role text,
  p_expires_at timestamptz,
  p_protocol_version smallint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session public.resume_comment_collaboration_sessions%ROWTYPE;
BEGIN
  PERFORM public.assert_resume_comment_service_role();

  IF p_protocol_version IS NULL
     OR p_protocol_version NOT IN (1, 2)
     OR p_default_role IS NULL
     OR p_default_role NOT IN ('editor', 'viewer')
     OR p_expires_at IS NULL
     OR p_expires_at <= pg_catalog.now() THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_collaboration_claim';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('resume-comment-session:' || p_session_id, 0)
  );

  SELECT sessions.*
  INTO v_session
  FROM public.resume_comment_collaboration_sessions AS sessions
  WHERE sessions.session_id = p_session_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_session.protocol_version <> p_protocol_version
       OR v_session.owner_user_id <> p_owner_user_id
       OR v_session.resume_id <> p_resume_id THEN
      RAISE EXCEPTION USING
        ERRCODE = 'P0409',
        MESSAGE = 'collaboration_session_conflict';
    END IF;

    IF v_session.revoked_at IS NOT NULL
       OR v_session.expires_at <= pg_catalog.now() THEN
      RAISE EXCEPTION USING ERRCODE = 'P0409', MESSAGE = 'session_id_retired';
    END IF;

    RETURN pg_catalog.jsonb_build_object(
      'sessionId', v_session.session_id,
      'resumeId', v_session.resume_id,
      'scopeId', v_session.scope_id,
      'ownerUserId', v_session.owner_user_id,
      'hostLeaseId', v_session.host_lease_id,
      'defaultRole', v_session.default_role,
      'expiresAt', v_session.expires_at,
      'protocolVersion', v_session.protocol_version
    );
  END IF;

  -- 既有会话只返回原租约，不延长原期限。新会话必须使用成员租约。
  IF p_protocol_version = 1 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0409', MESSAGE = 'upgrade_required';
  END IF;

  INSERT INTO public.resume_comment_collaboration_sessions (
    session_id,
    resume_id,
    scope_id,
    owner_user_id,
    host_lease_id,
    default_role,
    expires_at,
    revoked_at,
    protocol_version
  )
  VALUES (
    p_session_id,
    p_resume_id,
    p_scope_id,
    p_owner_user_id,
    gen_random_uuid(),
    p_default_role,
    p_expires_at,
    NULL,
    p_protocol_version
  )
  RETURNING * INTO v_session;

  RETURN pg_catalog.jsonb_build_object(
    'sessionId', v_session.session_id,
    'resumeId', v_session.resume_id,
    'scopeId', v_session.scope_id,
    'ownerUserId', v_session.owner_user_id,
    'hostLeaseId', v_session.host_lease_id,
    'defaultRole', v_session.default_role,
    'expiresAt', v_session.expires_at,
    'protocolVersion', v_session.protocol_version
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_resume_comment_collaboration_session_v2(
  text, uuid, uuid, uuid, text, timestamptz, smallint
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_resume_comment_collaboration_session_v2(
  text, uuid, uuid, uuid, text, timestamptz, smallint
) TO service_role;

COMMIT;
