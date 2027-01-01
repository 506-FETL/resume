BEGIN;
-- release: maintenance

-- 旧回执同时包含编辑、删除等操作，用创建事件匹配原始请求，不更改留言的编辑时间。
ALTER TABLE public.resume_comments ADD COLUMN client_request_id uuid;
ALTER TABLE public.resume_comments DISABLE TRIGGER set_resume_comments_updated_at;
UPDATE public.resume_comments c SET client_request_id = r.request_id
FROM public.resume_comment_requests r
JOIN public.resume_comment_events e ON e.thread_id::text = r.response->>'threadId'
  AND e.event_seq::text = r.response->>'eventSeq' AND e.type IN ('thread_created','comment_replied')
WHERE c.id::text = r.response->>'commentId' AND c.thread_id = e.thread_id
  AND r.completed_at IS NOT NULL;
ALTER TABLE public.resume_comments ENABLE TRIGGER set_resume_comments_updated_at;
CREATE UNIQUE INDEX resume_comments_client_request ON public.resume_comments
  (author_kind, coalesce(author_user_id,author_anonymous_id), client_request_id)
  WHERE client_request_id IS NOT NULL;

-- 匿名身份已有版本和密钥摘要唯一约束，同一密钥重试返回同一身份。
DROP FUNCTION public.create_resume_comment_anonymous_identity_v2(uuid,bigint,uuid,text,text,uuid);
CREATE FUNCTION public.create_resume_comment_anonymous_identity_v2(
  p_share_id uuid, p_version_id bigint, p_scope_id uuid, p_secret_hash text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  identity_id uuid;
  event_no bigint;
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  SELECT scopes.next_event_seq INTO event_no
  FROM public.resume_comment_scopes scopes JOIN public.resume_shares shares ON shares.id = p_share_id
  WHERE scopes.id = p_scope_id AND scopes.kind = 'version' AND scopes.archived_at IS NULL
    AND scopes.version_id = p_version_id AND shares.version_id = p_version_id
    AND shares.archived_at IS NULL AND shares.is_active AND shares.allow_comments;
  IF NOT FOUND THEN RAISE EXCEPTION 'share_unavailable' USING ERRCODE = 'P0002'; END IF;

  INSERT INTO public.resume_comment_anonymous_identities(share_id,version_id,secret_hash)
    VALUES(p_share_id,p_version_id,p_secret_hash)
    ON CONFLICT (version_id,secret_hash) DO UPDATE SET last_seen_at = now()
    RETURNING id INTO identity_id;
  RETURN jsonb_build_object('anonymousId',identity_id,'eventSeq',event_no);
END;
$$;
REVOKE ALL ON FUNCTION public.create_resume_comment_anonymous_identity_v2(uuid,bigint,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_resume_comment_anonymous_identity_v2(uuid,bigint,uuid,text) TO service_role;

-- 仅新留言和回复需要防重复创建。编辑只校验该条留言，重挂锚点时才校验讨论版本。
CREATE OR REPLACE FUNCTION public.execute_resume_comment_mutation_v1(
  p_op text, p_scope_id uuid, p_actor_kind text, p_actor_id uuid,
  p_actor_key text, p_request_id uuid, p_payload jsonb,
  p_network_key text, p_share_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  result jsonb;
  replayed boolean := false;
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

  -- 同一范围共用事件序号，在这里锁一次即可。
  SELECT document_hash INTO current_hash FROM public.resume_comment_scopes
    WHERE id = p_scope_id AND kind = 'version' AND version_id IS NOT NULL AND archived_at IS NULL
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;

  IF p_op IN ('create_thread','create_reply') THEN
    SELECT jsonb_build_object('threadId',c.thread_id,'commentId',c.id,'revision',t.revision,'eventSeq',e.event_seq)
    INTO result FROM public.resume_comments c
    JOIN public.resume_comment_threads t ON t.id = c.thread_id AND t.scope_id = p_scope_id
    JOIN public.resume_comment_events e ON e.scope_id = p_scope_id AND e.thread_id = c.thread_id
      AND e.type = event_type AND e.sanitized_payload->>'commentId' = c.id::text
    WHERE c.author_kind = p_actor_kind AND coalesce(c.author_user_id,c.author_anonymous_id) = p_actor_id
      AND c.client_request_id = p_request_id;
    replayed := FOUND;
  END IF;
  IF NOT replayed THEN
    retry_after := public.check_resume_comment_rate_limit(p_actor_key, p_network_key, p_share_id, thread);
    IF retry_after > 0 THEN
      RETURN jsonb_build_object('status', 'rate_limited', 'retryAfterSeconds', retry_after);
    END IF;

    IF p_op <> 'create_thread' THEN
      SELECT revision INTO revision_no FROM public.resume_comment_threads
        WHERE id = thread AND scope_id = p_scope_id AND deleted_at IS NULL;
      IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
      IF p_op = 'relink_anchor' AND revision_no IS DISTINCT FROM (p_payload->>'expectedRevision')::integer THEN
        RAISE EXCEPTION 'stale_revision' USING ERRCODE = 'P0409';
      END IF;
    END IF;

    -- 节点、引用和范围由 validate_resume_comment_thread_anchor 触发器校验。
    IF p_op IN ('create_thread','relink_anchor') AND current_hash IS DISTINCT FROM p_payload->>'documentHash' THEN
      RAISE EXCEPTION 'stale_document' USING ERRCODE = 'P0409';
    END IF;
    IF p_op IN ('resolve_thread','reopen_thread','relink_anchor') AND NOT manage_all AND NOT EXISTS (
      SELECT FROM public.resume_comments WHERE thread_id = thread AND parent_id IS NULL
        AND (author_user_id = user_id OR author_anonymous_id = anonymous_id)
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
      IF p_op = 'edit_comment' AND EXISTS (
        SELECT FROM public.resume_comments WHERE id = target AND thread_id = thread AND deleted_at IS NULL
          AND (manage_all OR author_user_id = user_id OR author_anonymous_id = anonymous_id)
          AND updated_at IS DISTINCT FROM (p_payload->>'expectedUpdatedAt')::timestamptz
      ) THEN
        RAISE EXCEPTION 'stale_revision' USING ERRCODE = 'P0409';
      END IF;
      UPDATE public.resume_comments SET
        body = CASE WHEN p_op = 'edit_comment' THEN p_payload->>'body' ELSE '' END,
        edited_at = CASE WHEN p_op = 'edit_comment' THEN now() ELSE edited_at END,
        deleted_at = CASE WHEN p_op = 'delete_comment' THEN now() END
        WHERE id = target AND thread_id = thread AND deleted_at IS NULL
          AND (manage_all OR author_user_id = user_id OR author_anonymous_id = anonymous_id);
      IF NOT FOUND THEN
        IF EXISTS (SELECT FROM public.resume_comments WHERE id = target AND thread_id = thread AND deleted_at IS NULL) THEN
          RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
        END IF;
        RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
      END IF;
    ELSIF p_op = 'delete_thread' AND NOT manage_all THEN
      RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
    END IF;

    IF p_op IN ('create_thread','create_reply') THEN
      INSERT INTO public.resume_comments(thread_id, parent_id, author_kind, author_user_id, author_anonymous_id, body, client_request_id)
        VALUES(thread, parent, p_actor_kind, user_id, anonymous_id, p_payload->>'body', p_request_id)
        RETURNING id INTO target;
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

    IF target IS NOT NULL THEN event_data := jsonb_build_object('commentId', target); END IF;
    event_no := public.append_resume_comment_event(p_scope_id, thread, event_type, p_actor_kind, p_actor_id, event_data);
    IF p_op IN ('create_thread','create_reply') THEN
      PERFORM private.upsert_resume_comment_thread_read_state_v1(p_scope_id, thread, p_actor_kind, p_actor_id, event_no);
    END IF;
    result := jsonb_strip_nulls(jsonb_build_object(
      'threadId', thread, 'commentId', target, 'revision', revision_no, 'eventSeq', event_no
    ));
  END IF;
  -- 操作号重放也只回读当前可见的目标讨论，不重复统计整个范围。
  WITH visible AS (
    SELECT t.id, t.scope_id, t.anchor, t.anchor_status, t.original_page_index,
      t.revision, t.resolved_at, t.resolved_by_kind, t.resolved_by_id,
      t.last_activity_at, t.created_at, t.updated_at
    FROM public.resume_comment_threads t
    WHERE t.scope_id=p_scope_id AND t.id=(result->>'threadId')::uuid AND t.deleted_at IS NULL
  ), replies AS (
    SELECT c.id,c.thread_id,c.parent_id,c.author_kind,c.author_user_id,c.author_anonymous_id,
      c.body,c.edited_at,c.deleted_at,c.created_at,c.updated_at
    FROM public.resume_comments c JOIN visible t ON t.id=c.thread_id
  ), participants AS (
    SELECT r.author_user_id AS id FROM replies r WHERE r.author_kind='user'
    UNION
    SELECT t.resolved_by_id FROM visible t WHERE t.resolved_by_kind='user'
  )
  SELECT result || jsonb_build_object(
    'thread', (SELECT to_jsonb(t) || jsonb_build_object('comments',
      (SELECT coalesce(jsonb_agg(r ORDER BY r.created_at,r.id),'[]') FROM replies r)) FROM visible t),
    'profiles', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',p.id,'full_name',p.full_name,'avatar_url',p.avatar_url)),'[]')
      FROM public.profiles p JOIN participants u ON u.id=p.id)
  ) INTO result;
  RETURN jsonb_build_object('status','ok','replayed',replayed,'data',result);
END;
$$;

DROP FUNCTION private.build_resume_comment_mutation_result_v1(uuid,text,jsonb,uuid);

DROP FUNCTION public.claim_resume_comment_request(text,uuid),
  public.create_resume_comment_anonymous_identity(uuid,uuid,text,text,uuid),
  public.sync_resume_working_comment_document_v2(uuid,uuid,jsonb,text,integer,date,jsonb,text,uuid);
DROP TABLE public.resume_comment_requests;

COMMIT;
