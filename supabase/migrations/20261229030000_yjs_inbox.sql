BEGIN;
-- release: maintenance

-- 旧页面只有在打开 Automerge 收件箱后才会启动公开 Yjs。切换入口，避免缓存旧页重新接入。
ALTER FUNCTION public.open_automerge_peer(text,uuid,text,smallint,uuid,jsonb) RENAME TO open_resume_editor_inbox;

-- 文档和富文本共用已授权的私有收件箱。禁止旧频道通过宽泛的 Realtime 策略。
CREATE POLICY yjs_legacy_read_guard ON realtime.messages AS RESTRICTIVE
FOR SELECT TO anon, authenticated
USING (topic NOT LIKE 'yjs:%' AND realtime.topic() NOT LIKE 'yjs:%');
CREATE POLICY yjs_legacy_send_guard ON realtime.messages AS RESTRICTIVE
FOR INSERT TO anon, authenticated
WITH CHECK (topic NOT LIKE 'yjs:%' AND realtime.topic() NOT LIKE 'yjs:%');

-- Automerge 握手也能携带正文。只读成员沿用评论的只读授权，不接入双向编辑通道。
CREATE OR REPLACE FUNCTION private.automerge_lease_valid(p_session_id text, p_user_id uuid, p_lease_id uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.resume_comment_collaboration_sessions s
    WHERE s.session_id = p_session_id AND s.revoked_at IS NULL
      AND s.expires_at > clock_timestamp()
      AND (
        (s.owner_user_id = p_user_id AND s.host_lease_id = p_lease_id)
        OR EXISTS (
          SELECT 1 FROM public.resume_comment_collaboration_members m
          WHERE m.session_id = s.session_id AND m.user_id = p_user_id AND m.role = 'editor'
            AND m.member_lease_id = p_lease_id AND m.protocol_version = s.protocol_version
            AND m.revoked_at IS NULL AND m.expires_at > clock_timestamp()
            AND (m.protocol_version = 1 OR EXISTS (
              SELECT 1 FROM public.resume_comment_collaboration_member_leases l
              WHERE l.session_id = m.session_id AND l.user_id = m.user_id
                AND l.member_lease_id = m.member_lease_id AND l.revoked_at IS NULL
                AND l.expires_at > clock_timestamp()
            ))
        )
      )
  );
$$;

CREATE FUNCTION public.send_resume_yjs_packet(p_inbox_id uuid, p_packet jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  sender private.automerge_peers%rowtype;
  recipient uuid;
  kind text := p_packet->>'kind';
  target text := p_packet->>'target';
BEGIN
  -- 与撤权共用租约锁，不能只依赖加入时缓存的 Realtime RLS。
  sender := private.assert_automerge_peer(p_inbox_id);
  IF NOT sender.ready THEN
    RAISE EXCEPTION 'collaboration_not_ready' USING ERRCODE = '42501';
  END IF;
  IF kind IS NULL OR kind NOT IN ('step1','step2','ack','awareness','update')
    OR jsonb_typeof(p_packet->'part') IS DISTINCT FROM 'string'
    OR octet_length(p_packet::text) > 200000
    OR (kind IN ('step2','ack') AND target IS NULL)
    OR (kind='step1' AND target IS NOT NULL) THEN
    RAISE EXCEPTION 'invalid_yjs_packet' USING ERRCODE = '22023';
  END IF;

  FOR recipient IN
    -- 房主优先，其次按最近心跳。无响应时将第一候选排到末尾，只剩一人时仍可重试。
    WITH eligible AS (
      SELECT p.inbox_id, row_number() OVER (
        ORDER BY (p.metadata->>'role' = 'host') DESC, p.expires_at DESC, p.peer_id
      ) AS priority
      FROM private.automerge_peers p
      WHERE p.session_id = sender.session_id AND p.inbox_id <> sender.inbox_id
        AND p.ready AND p.expires_at > clock_timestamp()
        AND (target IS NULL OR p.peer_id = target)
        AND private.automerge_lease_valid(p.session_id, p.user_id, p.lease_id)
    )
    SELECT inbox_id FROM eligible
    ORDER BY (kind='step1' AND p_packet->'retry' = 'true'::jsonb AND priority=1) IS TRUE, priority
    LIMIT CASE WHEN kind = 'step1' THEN 1 ELSE NULL END
  LOOP
    PERFORM realtime.send(jsonb_build_object(
      'sessionId',sender.session_id,'senderId',sender.peer_id,'packet',p_packet
    ),'yjs-packet','automerge:inbox:' || recipient::text,true);
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.send_resume_yjs_packet(uuid,jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_resume_yjs_packet(uuid,jsonb) TO authenticated;
COMMIT;
