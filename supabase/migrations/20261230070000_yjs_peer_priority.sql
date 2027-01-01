BEGIN;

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
  IF kind IS NULL OR kind NOT IN ('step1','step2','ack','awareness','update')
    OR jsonb_typeof(p_packet->'part') IS DISTINCT FROM 'string'
    OR octet_length(p_packet::text) > 200000
    OR (kind IN ('step2','ack') AND target IS NULL)
    OR (kind='step1' AND target IS NOT NULL) THEN
    RAISE EXCEPTION 'invalid_yjs_packet' USING ERRCODE = '22023';
  END IF;

  FOR recipient IN
    -- 刷新后本人的旧收件箱仍可能有效，先找其他用户，再按房主和最近心跳排序。
    WITH eligible AS (
      SELECT p.inbox_id, row_number() OVER (
        ORDER BY p.user_id = sender.user_id, (p.metadata->>'role' = 'host') DESC,
                 p.expires_at DESC, p.peer_id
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

COMMIT;
