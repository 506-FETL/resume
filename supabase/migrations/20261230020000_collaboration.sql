BEGIN;
-- release: maintenance

-- 旧客户端依赖单包入口。维护时先暂停新建协作，等编辑者保存并退出。
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.resume_comment_collaboration_sessions
    WHERE revoked_at IS NULL AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'active_collaboration_sessions' USING ERRCODE = '55006';
  END IF;
END;
$$;

-- 旧会话到期后不再参与替换正文时的批量撤权。
UPDATE public.resume_comment_collaboration_sessions
SET revoked_at=expires_at WHERE protocol_version=1 AND revoked_at IS NULL;

ALTER TABLE public.resume_comment_collaboration_sessions
  DROP CONSTRAINT resume_comment_collaboration_sessions_protocol_check,
  ADD CONSTRAINT resume_comment_collaboration_sessions_protocol_check
    CHECK (protocol_version = 2) NOT VALID;
ALTER TABLE public.resume_comment_collaboration_members
  DROP CONSTRAINT resume_comment_collaboration_members_protocol_check,
  ADD CONSTRAINT resume_comment_collaboration_members_protocol_check
    CHECK (protocol_version = 2) NOT VALID;

CREATE OR REPLACE FUNCTION public.claim_resume_comment_collaboration_session_v2(
  p_session_id text, p_resume_id uuid, p_scope_id uuid, p_owner_user_id uuid,
  p_default_role text, p_expires_at timestamptz, p_protocol_version smallint
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  s public.resume_comment_collaboration_sessions%ROWTYPE;
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  IF p_protocol_version IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'upgrade_required' USING ERRCODE = 'P0409';
  END IF;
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
    'ownerUserId', s.owner_user_id, 'hostLeaseId', s.host_lease_id,
    'defaultRole', s.default_role, 'expiresAt', s.expires_at, 'protocolVersion', 2
  );
END;
$$;

-- 加入和续期一次返回签发短期评论令牌所需的数据。只允许加入时替换成员凭证。
CREATE FUNCTION private.save_collaboration_member(
  p_session_id text, p_resume_id uuid, p_user_id uuid,
  p_member_lease_id uuid, p_protocol_version smallint, p_renew boolean
)
RETURNS jsonb LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  session_scope record;
  member public.resume_comment_collaboration_members%ROWTYPE;
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  IF p_protocol_version IS DISTINCT FROM 2 OR p_member_lease_id IS NULL THEN
    RAISE EXCEPTION 'invalid_member_claim' USING ERRCODE = '22023';
  END IF;

  SELECT s.scope_id, s.owner_user_id, s.default_role, c.version_id,
    least(s.expires_at, now() + interval '120 seconds') AS expires_at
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

  IF p_renew THEN
    UPDATE public.resume_comment_collaboration_members
    SET expires_at = session_scope.expires_at, last_seen_at = now()
    WHERE session_id = p_session_id AND user_id = p_user_id
      AND member_lease_id = p_member_lease_id AND protocol_version = 2
      AND revoked_at IS NULL AND expires_at > now()
    RETURNING * INTO member;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
    END IF;
  ELSE
    INSERT INTO public.resume_comment_collaboration_members (
      session_id, user_id, member_lease_id, role, expires_at
    ) VALUES (
      p_session_id, p_user_id, p_member_lease_id, session_scope.default_role, session_scope.expires_at
    )
    ON CONFLICT (session_id, user_id) DO UPDATE SET
      member_lease_id = EXCLUDED.member_lease_id, role = EXCLUDED.role,
      expires_at = EXCLUDED.expires_at, revoked_at = NULL, last_seen_at = now()
    RETURNING * INTO member;
  END IF;

  RETURN jsonb_build_object(
    'sessionId', member.session_id, 'userId', member.user_id,
    'memberLeaseId', member.member_lease_id, 'protocolVersion', 2,
    'role', member.role, 'expiresAt', member.expires_at, 'revokedAt', NULL,
    'ownerUserId', session_scope.owner_user_id, 'scopeId', session_scope.scope_id,
    'versionId', session_scope.version_id
  );
END;
$$;
REVOKE ALL ON FUNCTION private.save_collaboration_member(text,uuid,uuid,uuid,smallint,boolean)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.claim_resume_comment_collaboration_member_v2(
  p_session_id text, p_resume_id uuid, p_user_id uuid,
  p_member_lease_id uuid, p_protocol_version smallint
)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.save_collaboration_member($1, $2, $3, $4, $5, false);
$$;

CREATE OR REPLACE FUNCTION public.renew_resume_comment_collaboration_member_v2(
  p_session_id text, p_resume_id uuid, p_user_id uuid,
  p_member_lease_id uuid, p_protocol_version smallint
)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.save_collaboration_member($1, $2, $3, $4, $5, true);
$$;

CREATE OR REPLACE FUNCTION public.release_resume_comment_collaboration_member_v2(
  p_session_id text, p_resume_id uuid, p_user_id uuid,
  p_member_lease_id uuid, p_protocol_version smallint
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  UPDATE public.resume_comment_collaboration_members m
  SET revoked_at = coalesce(m.revoked_at, now())
  FROM public.resume_comment_collaboration_sessions s
  WHERE s.session_id = p_session_id AND s.resume_id = p_resume_id
    AND m.session_id = s.session_id AND m.user_id = p_user_id
    AND m.member_lease_id = p_member_lease_id AND m.protocol_version = 2 AND p_protocol_version = 2;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.revoke_resume_comment_collaboration_session_v2(
  p_session_id text, p_resume_id uuid, p_owner_user_id uuid,
  p_host_lease_id uuid, p_protocol_version smallint
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  UPDATE public.resume_comment_collaboration_sessions
  SET revoked_at = coalesce(revoked_at, now())
  WHERE session_id = p_session_id AND resume_id = p_resume_id
    AND owner_user_id = p_owner_user_id AND host_lease_id = p_host_lease_id
    AND protocol_version = 2 AND p_protocol_version = 2;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION private.assert_resume_comment_collaboration_lease_v1(
  p_session_id text, p_resume_id uuid, p_scope_id uuid, p_user_id uuid,
  p_role text, p_protocol_version smallint, p_member_lease_id uuid
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.resume_comment_collaboration_sessions s
    JOIN public.resume_comment_collaboration_members m USING (session_id)
    WHERE s.session_id = p_session_id AND s.resume_id = p_resume_id
      AND s.scope_id = p_scope_id AND m.user_id = p_user_id AND m.role = p_role
      AND s.protocol_version = 2 AND m.protocol_version = 2 AND p_protocol_version = 2
      AND m.member_lease_id = p_member_lease_id
      AND s.revoked_at IS NULL AND s.expires_at > now()
      AND m.revoked_at IS NULL AND m.expires_at > now()
  ) THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;
END;
$$;

-- 每次收发仍核对收件箱、身份和有效期，读取权限不再锁住同房间的其他成员。
CREATE OR REPLACE FUNCTION private.automerge_lease_valid(
  p_session_id text, p_user_id uuid, p_lease_id uuid
)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.resume_comment_collaboration_sessions s
    WHERE s.session_id = p_session_id AND s.protocol_version = 2
      AND s.revoked_at IS NULL AND s.expires_at > now()
      AND ((s.owner_user_id = p_user_id AND s.host_lease_id = p_lease_id)
        OR EXISTS (
          SELECT 1 FROM public.resume_comment_collaboration_members m
          WHERE m.session_id = s.session_id AND m.user_id = p_user_id
            AND m.member_lease_id = p_lease_id AND m.role = 'editor'
            AND m.protocol_version = 2 AND m.revoked_at IS NULL AND m.expires_at > now()
        ))
  );
$$;

CREATE OR REPLACE FUNCTION private.assert_automerge_peer(p_inbox_id uuid)
RETURNS private.automerge_peers LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  peer private.automerge_peers%ROWTYPE;
BEGIN
  SELECT * INTO peer FROM private.automerge_peers p
  WHERE p.inbox_id = p_inbox_id AND p.user_id = auth.uid()
    AND p.expires_at > now() AND private.automerge_lease_valid(p.session_id, p.user_id, p.lease_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;
  RETURN peer;
END;
$$;

CREATE OR REPLACE FUNCTION public.open_resume_editor_inbox(
  p_session_id text, p_resume_id uuid, p_peer_id text,
  p_protocol_version smallint, p_lease_id uuid, p_metadata jsonb DEFAULT '{}'
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_host boolean;
  inbox uuid;
BEGIN
  SELECT owner_user_id = auth.uid() INTO is_host
  FROM public.resume_comment_collaboration_sessions
  WHERE session_id = p_session_id AND resume_id = p_resume_id AND p_protocol_version = 2
    AND private.automerge_lease_valid(p_session_id, auth.uid(), p_lease_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_peer_id IS NULL OR length(p_peer_id) NOT BETWEEN 1 AND 200
    OR jsonb_typeof(p_metadata) IS DISTINCT FROM 'object' OR octet_length(p_metadata::text) > 4096 THEN
    RAISE EXCEPTION 'invalid_peer' USING ERRCODE = '22023';
  END IF;

  DELETE FROM private.automerge_peers WHERE session_id = p_session_id AND expires_at <= now();
  INSERT INTO private.automerge_peers AS p(session_id, peer_id, user_id, lease_id, metadata, expires_at)
  VALUES (p_session_id, p_peer_id, auth.uid(), p_lease_id,
    p_metadata || jsonb_build_object('userId', auth.uid(), 'peerId', p_peer_id,
      'role', CASE WHEN is_host THEN 'host' ELSE 'guest' END), now() + interval '45 seconds')
  ON CONFLICT (session_id, peer_id) DO UPDATE SET
    inbox_id = gen_random_uuid(), ready = false, metadata = EXCLUDED.metadata,
    expires_at = EXCLUDED.expires_at
  WHERE p.user_id = auth.uid() AND p.lease_id = p_lease_id
  RETURNING inbox_id INTO inbox;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'peer_identity_conflict' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object('inboxId', inbox, 'topic', 'automerge:inbox:' || inbox::text);
END;
$$;

-- 关闭后房主也无法再发包，结束通知与撤权在同一事务中完成。
CREATE OR REPLACE FUNCTION private.retire_automerge_inboxes()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_TABLE_NAME = 'resume_comment_collaboration_members' THEN
    IF TG_OP = 'DELETE' THEN
      DELETE FROM private.automerge_peers WHERE session_id = OLD.session_id AND user_id = OLD.user_id;
    ELSIF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NOT NULL
      OR OLD.expires_at <= clock_timestamp() OR OLD.member_lease_id <> NEW.member_lease_id
      OR OLD.protocol_version <> NEW.protocol_version THEN
      DELETE FROM private.automerge_peers WHERE session_id = OLD.session_id AND user_id = OLD.user_id;
    END IF;
  ELSIF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NOT NULL
    OR OLD.expires_at <= clock_timestamp() OR OLD.host_lease_id <> NEW.host_lease_id
    OR OLD.protocol_version <> NEW.protocol_version THEN
    IF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN
      PERFORM realtime.send(
        jsonb_build_object('type', 'share-ended', 'sessionId', OLD.session_id),
        'automerge-control', 'automerge:inbox:' || p.inbox_id::text, true
      )
      FROM private.automerge_peers p
      WHERE p.session_id = OLD.session_id AND p.user_id <> OLD.owner_user_id
        AND p.ready AND p.expires_at > now();
    END IF;
    DELETE FROM private.automerge_peers WHERE session_id = OLD.session_id;
  END IF;
  RETURN NULL;
END;
$$;

-- 同一批同步消息只校验一次发件人。每一条仍按指定目标核验收件人。
CREATE OR REPLACE FUNCTION public.send_automerge_sync_batch(p_inbox_id uuid, p_payloads jsonb[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  sender private.automerge_peers%ROWTYPE;
  payload jsonb;
BEGIN
  sender := private.assert_automerge_peer(p_inbox_id);
  IF NOT sender.ready OR p_payloads IS NULL OR cardinality(p_payloads) NOT BETWEEN 1 AND 32 THEN
    RAISE EXCEPTION 'invalid_message_batch' USING ERRCODE = '22023';
  END IF;
  FOREACH payload IN ARRAY p_payloads LOOP
    IF jsonb_typeof(payload->'targetId') IS DISTINCT FROM 'string'
      OR jsonb_typeof(payload->'message') IS DISTINCT FROM 'string'
      OR jsonb_typeof(payload->'documentId') IS DISTINCT FROM 'string'
      OR octet_length(payload::text) > 240000 THEN
      RAISE EXCEPTION 'invalid_message' USING ERRCODE = '22023';
    END IF;
    PERFORM realtime.send(
      payload || jsonb_build_object('senderId', sender.peer_id, 'userId', sender.user_id,
        'sessionId', sender.session_id, 'metadata', sender.metadata),
      'automerge-sync', 'automerge:inbox:' || r.inbox_id::text, true
    )
    FROM private.automerge_peers r
    WHERE r.session_id = sender.session_id AND r.peer_id = payload->>'targetId'
      AND r.inbox_id <> sender.inbox_id AND r.ready AND r.expires_at > now()
      AND private.automerge_lease_valid(r.session_id, r.user_id, r.lease_id);
  END LOOP;
END;
$$;

DROP FUNCTION public.send_automerge_message(uuid, text, jsonb);
DROP TABLE public.resume_comment_collaboration_member_leases;

COMMIT;
