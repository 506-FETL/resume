BEGIN;
-- release: maintenance

-- 评论事件、父评论、当前线程的已读游标和回执一次提交。
-- 回放只读取当前线程，不重复扣限额或改写事件。
CREATE OR REPLACE FUNCTION public.execute_resume_comment_mutation_v1(
  p_op text, p_scope_id uuid, p_actor_kind text, p_actor_id uuid,
  p_actor_key text, p_request_id uuid, p_payload jsonb,
  p_network_key text, p_share_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  result jsonb;
  replayed boolean;
  retry_after integer;
  current_hash text;
  thread uuid := (p_payload->>'threadId')::uuid;
  revision_no integer;
  parent uuid;
  target uuid;
  event_type text;
  event_no bigint;
  event_data jsonb := '{}';
  manage_all boolean := coalesce((p_payload->>'manageAll')::boolean, false);
  user_id uuid := CASE WHEN p_actor_kind = 'user' THEN p_actor_id END;
  anonymous_id uuid := CASE WHEN p_actor_kind = 'anonymous' THEN p_actor_id END;
  legacy_id uuid := nullif(p_payload->>'legacyAnonymousId','')::uuid;
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  IF p_actor_id IS NULL OR (user_id IS NULL AND anonymous_id IS NULL)
    OR p_request_id IS NULL OR length(coalesce(p_actor_key,'')) NOT BETWEEN 3 AND 256
    OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid comment mutation' USING ERRCODE = '22023';
  END IF;

  event_type := CASE p_op
    WHEN 'create_thread' THEN 'thread_created'
    WHEN 'create_reply' THEN 'comment_replied'
    WHEN 'edit_comment' THEN 'comment_edited'
    WHEN 'delete_comment' THEN 'comment_deleted'
    WHEN 'delete_thread' THEN 'thread_deleted'
    WHEN 'resolve_thread' THEN 'thread_resolved'
    WHEN 'reopen_thread' THEN 'thread_reopened'
    WHEN 'relink_anchor' THEN 'anchor_relinked'
  END;
  IF event_type IS NULL THEN RAISE EXCEPTION 'invalid comment mutation' USING ERRCODE = '22023'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('resume-comment-request:' || p_actor_key || ':' || p_request_id::text, 0));
  SELECT response INTO result FROM public.resume_comment_requests
    WHERE actor_key = p_actor_key AND request_id = p_request_id AND completed_at IS NOT NULL;
  replayed := FOUND;
  IF NOT replayed THEN
    retry_after := public.check_resume_comment_rate_limit(p_actor_key, p_network_key, p_share_id, thread);
    IF retry_after > 0 THEN
      RETURN jsonb_build_object('status', 'rate_limited', 'retryAfterSeconds', retry_after);
    END IF;

    SELECT document_hash INTO current_hash FROM public.resume_comment_scopes
      WHERE id = p_scope_id AND kind = 'version' AND version_id IS NOT NULL AND archived_at IS NULL
      FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;

    IF p_op <> 'create_thread' THEN
      SELECT revision INTO revision_no FROM public.resume_comment_threads
        WHERE id = thread AND scope_id = p_scope_id AND deleted_at IS NULL FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
      IF revision_no IS DISTINCT FROM (p_payload->>'expectedRevision')::integer THEN
        RAISE EXCEPTION 'stale_revision' USING ERRCODE = 'P0409';
      END IF;
    END IF;

    -- 节点、引用和范围由 validate_resume_comment_thread_anchor 触发器校验。
    IF p_op IN ('create_thread','relink_anchor') AND current_hash IS DISTINCT FROM p_payload->>'documentHash' THEN
      RAISE EXCEPTION 'stale_document' USING ERRCODE = 'P0409';
    END IF;
    IF p_op IN ('resolve_thread','reopen_thread','relink_anchor') AND NOT manage_all AND NOT EXISTS (
      SELECT FROM public.resume_comments WHERE thread_id = thread AND parent_id IS NULL
        AND (author_user_id = user_id OR author_anonymous_id IN (anonymous_id, legacy_id))
    ) THEN
      RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
    END IF;

    IF p_op = 'create_thread' THEN
      INSERT INTO public.resume_comment_threads(scope_id, anchor, original_page_index)
        VALUES(p_scope_id, p_payload->'anchor', (p_payload->>'originalPageIndex')::integer)
        RETURNING id, revision INTO thread, revision_no;
    ELSIF p_op = 'create_reply' THEN
      -- validate_resume_comment_parent 已在插入时核对父评论所属线程。
      parent := (p_payload->>'parentCommentId')::uuid;
      IF parent IS NULL THEN RAISE EXCEPTION 'missing reply parent' USING ERRCODE = '22023'; END IF;
    ELSIF p_op IN ('edit_comment','delete_comment') THEN
      target := (p_payload->>'commentId')::uuid;
      PERFORM 1 FROM public.resume_comments WHERE id = target AND thread_id = thread AND deleted_at IS NULL FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
      UPDATE public.resume_comments SET
        body = CASE WHEN p_op = 'edit_comment' THEN p_payload->>'body' ELSE '' END,
        edited_at = CASE WHEN p_op = 'edit_comment' THEN now() ELSE edited_at END,
        deleted_at = CASE WHEN p_op = 'delete_comment' THEN now() END
        WHERE id = target AND (manage_all OR author_user_id = user_id OR author_anonymous_id IN (anonymous_id, legacy_id));
      IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501'; END IF;
    ELSIF p_op = 'delete_thread' AND NOT manage_all THEN
      RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
    END IF;

    IF p_op IN ('create_thread','create_reply') THEN
      INSERT INTO public.resume_comments(thread_id, parent_id, author_kind, author_user_id, author_anonymous_id, body)
        VALUES(thread, parent, p_actor_kind, user_id, anonymous_id, p_payload->>'body')
        RETURNING id INTO target;
      event_data := jsonb_build_object('clientRequestId', p_request_id);
    END IF;

    -- 更新 anchor 会触发选区校验，其他操作不能重验已脱离正文的锚点。
    IF p_op = 'relink_anchor' THEN
      UPDATE public.resume_comment_threads
        SET anchor = p_payload->'anchor', anchor_status = 'anchored',
          original_page_index = (p_payload->>'originalPageIndex')::integer,
          revision = revision + 1, last_activity_at = now()
        WHERE id = thread RETURNING revision INTO revision_no;
    ELSIF p_op IN ('resolve_thread','reopen_thread') THEN
      UPDATE public.resume_comment_threads
        SET revision = revision + 1, last_activity_at = now(),
          resolved_at = CASE WHEN p_op = 'resolve_thread' THEN now() END,
          resolved_by_kind = CASE WHEN p_op = 'resolve_thread' THEN p_actor_kind END,
          resolved_by_id = CASE WHEN p_op = 'resolve_thread' THEN p_actor_id END
        WHERE id = thread RETURNING revision INTO revision_no;
    ELSIF p_op <> 'create_thread' THEN
      UPDATE public.resume_comment_threads
        SET revision = revision + 1, last_activity_at = now(),
          deleted_at = CASE WHEN p_op = 'delete_thread' THEN now() END
        WHERE id = thread RETURNING revision INTO revision_no;
    END IF;

    IF target IS NOT NULL THEN event_data := event_data || jsonb_build_object('commentId', target); END IF;
    event_no := public.append_resume_comment_event(p_scope_id, thread, event_type, p_actor_kind, p_actor_id, event_data);
    IF p_op IN ('create_thread','create_reply') THEN
      PERFORM private.upsert_resume_comment_thread_read_state_v1(p_scope_id, thread, p_actor_kind, p_actor_id, event_no);
    END IF;
    result := jsonb_strip_nulls(jsonb_build_object(
      'threadId', thread, 'commentId', target, 'revision', revision_no, 'eventSeq', event_no
    ));
    INSERT INTO public.resume_comment_requests(actor_key, request_id, response, completed_at)
      VALUES(p_actor_key, p_request_id, result, now());
  END IF;
  RETURN jsonb_build_object('status', 'ok', 'replayed', replayed,
    'data', result || private.build_resume_comment_mutation_result_v1(p_scope_id, p_op, result, p_request_id));
END;
$$;

-- 已读只推进游标。全部读完时提升范围游标，并清除已经覆盖的线程记录。
CREATE FUNCTION public.mark_resume_comment_read(
  p_scope_id uuid, p_thread_id uuid, p_actor_kind text, p_actor_id uuid, p_event_seq bigint
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  head bigint;
  target bigint;
  scope_read bigint;
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  IF p_actor_kind IS NULL OR p_actor_kind NOT IN ('user','anonymous') OR p_actor_id IS NULL THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '22023';
  END IF;
  SELECT next_event_seq INTO head FROM public.resume_comment_scopes
    WHERE id = p_scope_id AND kind = 'version' AND archived_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
  target := least(greatest(p_event_seq, 0), head);
  scope_read := target;
  IF p_thread_id IS NOT NULL THEN
    SELECT least(target, coalesce(max(e.event_seq), 0)) INTO target
      FROM public.resume_comment_threads t LEFT JOIN public.resume_comment_events e
        ON e.thread_id = t.id AND e.type IN ('thread_created','comment_replied')
      WHERE t.scope_id = p_scope_id AND t.id = p_thread_id AND t.deleted_at IS NULL
      GROUP BY t.id;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
    PERFORM private.upsert_resume_comment_thread_read_state_v1(p_scope_id, p_thread_id, p_actor_kind, p_actor_id, target);
    SELECT coalesce(max(last_read_event_seq), 0) INTO scope_read FROM public.resume_comment_read_states
      WHERE scope_id = p_scope_id AND principal_kind = p_actor_kind
        AND coalesce(principal_user_id, principal_anonymous_id) = p_actor_id;

    IF EXISTS (
      SELECT FROM public.resume_comment_events e
      JOIN public.resume_comment_threads t ON t.id = e.thread_id AND t.deleted_at IS NULL
      LEFT JOIN private.resume_comment_thread_read_states r ON r.scope_id = e.scope_id AND r.thread_id = t.id
        AND r.principal_kind = p_actor_kind AND coalesce(r.principal_user_id, r.principal_anonymous_id) = p_actor_id
      WHERE e.scope_id = p_scope_id AND e.type IN ('thread_created','comment_replied')
        AND e.event_seq > greatest(scope_read, r.last_read_event_seq)
    ) THEN
      RETURN jsonb_build_object('eventSeq', target, 'scopeLastReadEventSeq', scope_read, 'threadId', p_thread_id);
    END IF;
    scope_read := head;
  END IF;

  IF p_actor_kind = 'user' THEN
    INSERT INTO public.resume_comment_read_states AS r(scope_id, principal_kind, principal_user_id, last_read_event_seq)
      VALUES(p_scope_id, p_actor_kind, p_actor_id, scope_read)
      ON CONFLICT (scope_id, principal_user_id) WHERE principal_kind = 'user' DO UPDATE
      SET last_read_event_seq = greatest(r.last_read_event_seq, excluded.last_read_event_seq), updated_at = now()
      RETURNING last_read_event_seq INTO scope_read;
  ELSE
    INSERT INTO public.resume_comment_read_states AS r(scope_id, principal_kind, principal_anonymous_id, last_read_event_seq)
      VALUES(p_scope_id, p_actor_kind, p_actor_id, scope_read)
      ON CONFLICT (scope_id, principal_anonymous_id) WHERE principal_kind = 'anonymous' DO UPDATE
      SET last_read_event_seq = greatest(r.last_read_event_seq, excluded.last_read_event_seq), updated_at = now()
      RETURNING last_read_event_seq INTO scope_read;
  END IF;
  DELETE FROM private.resume_comment_thread_read_states
    WHERE scope_id = p_scope_id AND principal_kind = p_actor_kind
      AND coalesce(principal_user_id, principal_anonymous_id) = p_actor_id AND last_read_event_seq <= scope_read;
  RETURN jsonb_build_object('eventSeq', target, 'scopeLastReadEventSeq', scope_read, 'threadId', p_thread_id);
END;
$$;

REVOKE ALL ON FUNCTION public.mark_resume_comment_read(uuid,uuid,text,uuid,bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_resume_comment_read(uuid,uuid,text,uuid,bigint) TO service_role;

DROP FUNCTION public.mark_resume_comment_thread_read_v1, public.execute_resume_version_comment_write,
  public.execute_resume_version_comment_write_without_thread_reads_v1, public.execute_resume_comment_write,
  public.assert_resume_comment_anchor;
DROP FUNCTION IF EXISTS public.mark_resume_comment_thread_read_pre_request_lock_v1,
  public.execute_resume_version_comment_write_pre_request_lock_v1;

COMMIT;
