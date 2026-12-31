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


DROP POLICY automerge_inbox_read ON realtime.messages;
DROP POLICY automerge_read_guard ON realtime.messages;
DROP POLICY automerge_write_guard ON realtime.messages;
DROP POLICY automerge_anon_guard ON realtime.messages;
DROP POLICY editor_caret_receive ON realtime.messages;
DROP POLICY editor_caret_send ON realtime.messages;
DROP POLICY editor_caret_guard ON realtime.messages;
DROP POLICY editor_caret_anon_guard ON realtime.messages;
DROP TRIGGER retire_automerge_member_inboxes ON public.resume_comment_collaboration_members;
DROP TRIGGER retire_automerge_session_inboxes ON public.resume_comment_collaboration_sessions;
DROP FUNCTION private.retire_automerge_inboxes(),private.can_receive_automerge(text),private.can_use_editor_caret(text);
DROP FUNCTION public.send_automerge_sync_batch(uuid,jsonb[]),public.send_resume_yjs_packet(uuid,jsonb),
  public.refresh_automerge_peer(uuid),public.close_automerge_peer(uuid),
  public.open_resume_editor_inbox(text,uuid,text,smallint,uuid,jsonb);
DROP FUNCTION private.assert_automerge_peer(uuid),private.automerge_lease_valid(text,uuid,uuid);
DROP TABLE private.automerge_peers;

-- 房主由会话归属确认，访客只在加入和退出时登记，凭证跟随本次会话到期。
DROP FUNCTION public.revoke_resume_comment_collaboration_session_v2(text,uuid,uuid,uuid,smallint);
ALTER TABLE public.resume_comment_collaboration_sessions DROP COLUMN host_lease_id;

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
    'ownerUserId', s.owner_user_id,
    'defaultRole', s.default_role, 'expiresAt', s.expires_at, 'protocolVersion', 2
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_resume_comment_collaboration_member_v2(
  p_session_id text, p_resume_id uuid, p_user_id uuid,
  p_member_lease_id uuid, p_protocol_version smallint
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  session_scope record;
  member public.resume_comment_collaboration_members%ROWTYPE;
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  IF p_protocol_version IS DISTINCT FROM 2 OR p_member_lease_id IS NULL THEN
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
    'memberLeaseId', member.member_lease_id, 'protocolVersion', 2,
    'role', member.role, 'expiresAt', member.expires_at, 'revokedAt', NULL,
    'ownerUserId', session_scope.owner_user_id, 'scopeId', session_scope.scope_id,
    'versionId', session_scope.version_id
  );
END;
$$;

CREATE FUNCTION public.revoke_resume_comment_collaboration_session_v2(
  p_session_id text, p_resume_id uuid, p_owner_user_id uuid
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  UPDATE public.resume_comment_collaboration_sessions
  SET revoked_at = coalesce(revoked_at, now())
  WHERE session_id = p_session_id AND resume_id = p_resume_id AND owner_user_id = p_owner_user_id;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.revoke_resume_comment_collaboration_session_v2(text,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_resume_comment_collaboration_session_v2(text,uuid,uuid) TO service_role;

-- 只读成员不能接入双向正文同步。Presence 只用于发现同伴，不能决定权限。
CREATE FUNCTION private.can_join_collaboration(p_topic text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT FROM public.resume_comment_collaboration_sessions s
    JOIN public.resume_comment_scopes c ON c.id=s.scope_id AND c.archived_at IS NULL
    WHERE s.session_id = substr(p_topic, 8) AND s.protocol_version=2
      AND s.revoked_at IS NULL AND s.expires_at > now()
      AND (s.owner_user_id = auth.uid() OR EXISTS (
        SELECT FROM public.resume_comment_collaboration_members m
        WHERE m.session_id = s.session_id AND m.user_id = auth.uid()
          AND m.role='editor' AND m.revoked_at IS NULL AND m.expires_at > now()
      ))
  );
$$;
REVOKE ALL ON FUNCTION private.can_join_collaboration(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.can_join_collaboration(text) TO authenticated;

CREATE POLICY collaboration_receive ON realtime.messages FOR SELECT TO authenticated
  USING (topic LIKE 'collab:%' AND topic = realtime.topic());
CREATE POLICY collaboration_send ON realtime.messages FOR INSERT TO authenticated
  WITH CHECK (topic LIKE 'collab:%' AND topic = realtime.topic());
CREATE POLICY collaboration_guard ON realtime.messages AS RESTRICTIVE FOR ALL TO authenticated
  USING ((topic NOT LIKE 'collab:%' AND realtime.topic() NOT LIKE 'collab:%') OR
    (extension IN ('broadcast','presence') AND topic = realtime.topic() AND private.can_join_collaboration(topic)));
CREATE POLICY collaboration_anon_guard ON realtime.messages AS RESTRICTIVE FOR ALL TO anon
  USING (topic NOT LIKE 'collab:%' AND realtime.topic() NOT LIKE 'collab:%');

CREATE FUNCTION private.end_collaboration_room() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM realtime.send(jsonb_build_object('type','share-ended','sessionId',OLD.session_id),
    'automerge-control','collab:'||OLD.session_id,true);
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION private.end_collaboration_room() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER end_collaboration_room AFTER UPDATE OF revoked_at
  ON public.resume_comment_collaboration_sessions FOR EACH ROW
  WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL)
  EXECUTE FUNCTION private.end_collaboration_room();

COMMIT;
