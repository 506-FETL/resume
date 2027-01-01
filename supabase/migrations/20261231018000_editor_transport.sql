BEGIN;
-- release: maintenance

-- 只有加入时创建成员身份。编辑和评论共用同一个成员记录。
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
DROP FUNCTION public.renew_resume_comment_collaboration_member_v2(text,uuid,uuid,uuid,smallint);
DROP FUNCTION private.save_collaboration_member(text,uuid,uuid,uuid,smallint,boolean);

CREATE OR REPLACE FUNCTION public.refresh_automerge_peer(p_inbox_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p private.automerge_peers%ROWTYPE; v_peers jsonb;
BEGIN
  p := private.assert_automerge_peer(p_inbox_id);
  UPDATE public.resume_comment_collaboration_members m
    SET expires_at = least(s.expires_at, now() + interval '120 seconds'), last_seen_at = now()
    FROM public.resume_comment_collaboration_sessions s
    WHERE m.session_id = p.session_id AND s.session_id = m.session_id AND m.user_id = p.user_id
      AND m.member_lease_id = p.lease_id AND m.revoked_at IS NULL;
  UPDATE private.automerge_peers SET ready = true, expires_at = now() + interval '120 seconds'
    WHERE inbox_id = p_inbox_id;
  SELECT coalesce(jsonb_agg(jsonb_build_object('peerId', peer_id, 'metadata', metadata)), '[]'::jsonb)
    INTO v_peers FROM private.automerge_peers r
    WHERE r.session_id = p.session_id AND r.inbox_id <> p.inbox_id AND r.ready
      AND r.expires_at > clock_timestamp() AND private.automerge_lease_valid(r.session_id, r.user_id, r.lease_id);
  RETURN v_peers;
END;
$$;

CREATE OR REPLACE FUNCTION public.send_resume_yjs_packet(p_inbox_id uuid, p_packet jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  sender private.automerge_peers%rowtype;
  recipient uuid;
  kind text := p_packet->>'kind';
  target text := p_packet->>'target';
BEGIN
  sender := private.assert_automerge_peer(p_inbox_id);
  IF NOT sender.ready THEN
    RAISE EXCEPTION 'collaboration_not_ready' USING ERRCODE = '42501';
  END IF;
  IF kind IS NULL OR kind NOT IN ('step1','step2','update')
    OR jsonb_typeof(p_packet->'data') IS DISTINCT FROM 'string'
    OR octet_length(p_packet::text) > 200000
    OR (kind='step2' AND (target IS NULL OR jsonb_typeof(p_packet->'vector') IS DISTINCT FROM 'string'))
    OR (kind='step1' AND target IS NOT NULL) THEN
    RAISE EXCEPTION 'invalid_yjs_packet' USING ERRCODE = '22023';
  END IF;

  FOR recipient IN
    SELECT p.inbox_id FROM private.automerge_peers p
    WHERE p.session_id = sender.session_id AND p.inbox_id <> sender.inbox_id
      AND p.ready AND p.expires_at > now()
      AND (kind <> 'step1' OR p.user_id <> sender.user_id)
      AND (target IS NULL OR p.peer_id = target)
      AND private.automerge_lease_valid(p.session_id, p.user_id, p.lease_id)
  LOOP
    PERFORM realtime.send(jsonb_build_object(
      'sessionId',sender.session_id,'senderId',sender.peer_id,'packet',p_packet
    ),'yjs-packet','automerge:inbox:' || recipient::text,true);
  END LOOP;
END;
$$;

-- 光标位置独立广播，正文仍经授权后的收件箱发送。
CREATE FUNCTION private.can_use_editor_caret(p_topic text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM private.automerge_peers p
    WHERE p.user_id=auth.uid() AND p_topic='editor-caret:' || p.session_id
      AND p.ready AND p.expires_at > now()
      AND private.automerge_lease_valid(p.session_id,p.user_id,p.lease_id));
$$;
REVOKE ALL ON FUNCTION private.can_use_editor_caret(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.can_use_editor_caret(text) TO authenticated;

CREATE POLICY editor_caret_receive ON realtime.messages FOR SELECT TO authenticated
  USING (topic LIKE 'editor-caret:%' AND topic=realtime.topic() AND extension='broadcast');
CREATE POLICY editor_caret_send ON realtime.messages FOR INSERT TO authenticated
  WITH CHECK (topic LIKE 'editor-caret:%' AND topic=realtime.topic() AND extension='broadcast');
CREATE POLICY editor_caret_guard ON realtime.messages AS RESTRICTIVE FOR ALL TO authenticated
  USING ((topic NOT LIKE 'editor-caret:%' AND realtime.topic() NOT LIKE 'editor-caret:%') OR
    (extension='broadcast' AND topic=realtime.topic() AND private.can_use_editor_caret(topic)));
CREATE POLICY editor_caret_anon_guard ON realtime.messages AS RESTRICTIVE FOR ALL TO anon
  USING (topic NOT LIKE 'editor-caret:%' AND realtime.topic() NOT LIKE 'editor-caret:%');
COMMIT;
