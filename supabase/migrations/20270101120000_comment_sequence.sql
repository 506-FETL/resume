begin;
-- release: maintenance

-- 未读和创建重试只需要每条留言首次发布时的序号。保留旧日志与原编辑时间。
alter table public.resume_comments add column created_event_seq bigint;
alter table public.resume_comments disable trigger set_resume_comments_updated_at;
update public.resume_comments c set created_event_seq = e.event_seq
from public.resume_comment_events e
where e.thread_id = c.thread_id and e.type in ('thread_created','comment_replied')
  and e.sanitized_payload->>'commentId' = c.id::text;
alter table public.resume_comments enable trigger set_resume_comments_updated_at;

create or replace function private.build_resume_comment_bootstrap_v1(p_access jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  with scope as (
    select id, kind, owner_user_id, resume_id, version_id, history_version_id, share_release_id,
      document_hash, document_revision, projection_reference_date, next_event_seq, archived_at,
      jsonb_build_object('nodes', coalesce((
        select jsonb_agg(jsonb_build_object('nodeKey', n->>'nodeKey', 'nodeTextHash', n->>'nodeTextHash') order by pos)
        from jsonb_array_elements(s.anchor_document->'nodes') with ordinality as nodes(n, pos)
      ), '[]')) as anchor_document
    from public.resume_comment_scopes s
    where id = (p_access->>'scopeId')::uuid and version_id = (p_access->>'versionId')::bigint
      and kind = 'version' and archived_at is null
  ), reader as (
    select s.id, a.kind, a.actor, coalesce(r.last_read_event_seq, 0) as cursor
    from scope s
    cross join (select p_access->>'actorKind' as kind, (p_access->>'actorId')::uuid as actor) a
    left join public.resume_comment_read_states r on r.scope_id = s.id and r.principal_kind = a.kind
      and coalesce(r.principal_user_id,r.principal_anonymous_id) = a.actor
  ), threads as (
    select id, scope_id, anchor, anchor_status, original_page_index, revision,
      resolved_at, resolved_by_kind, resolved_by_id, last_activity_at, created_at, updated_at
    from public.resume_comment_threads where scope_id = (select id from scope) and deleted_at is null
  ), comments as (
    select c.id, c.thread_id, c.parent_id, c.author_kind, c.author_user_id, c.author_anonymous_id,
      c.body, c.edited_at, c.deleted_at, c.created_at, c.updated_at, c.created_event_seq
    from public.resume_comments c join threads t on t.id = c.thread_id
  ), replies as (
    select c.thread_id, max(c.created_event_seq) as latest,
      jsonb_agg(to_jsonb(c) - 'created_event_seq' order by c.created_at, c.id) as items
    from comments c group by c.thread_id
  ), participants as (
    select author_user_id as id from comments where author_kind = 'user'
    union select resolved_by_id from threads where resolved_by_kind = 'user'
  ), discussion as (
    select t.id, t.last_activity_at, coalesce(c.latest, 0) as latest,
      greatest(a.cursor, r.last_read_event_seq) as seen,
      to_jsonb(t) || jsonb_build_object('comments', coalesce(c.items, '[]')) as item
    from threads t cross join reader a
    left join replies c on c.thread_id = t.id
    left join private.resume_comment_thread_read_states r on r.thread_id = t.id
      and r.scope_id = t.scope_id and r.principal_kind = a.kind
      and coalesce(r.principal_user_id,r.principal_anonymous_id) = a.actor
  )
  select jsonb_build_object(
    'status', 'ok', 'access', p_access, 'eventSeq', s.next_event_seq,
    'bootstrap', jsonb_build_object(
      'scope', to_jsonb(s),
      'threads', coalesce((select jsonb_agg(item order by last_activity_at desc, id) from discussion), '[]'),
      'profiles', coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'full_name',p.full_name,
        'avatar_url',p.avatar_url) order by p.id) from public.profiles p join participants u on u.id = p.id), '[]'),
      'lastReadEventSeq', a.cursor,
      'threadReadStates', coalesce((select jsonb_agg(jsonb_build_object('threadId',id,
        'latestCommentEventSeq',latest,'lastReadEventSeq',seen,'unread',latest > seen) order by id)
        from discussion), '[]')
    )
  ) from scope s cross join reader a;
$$;
drop function private.build_resume_comment_thread_read_states_v1(jsonb);

CREATE OR REPLACE FUNCTION public.execute_resume_comment_mutation_v1(
  p_op text, p_scope_id uuid, p_actor_kind text, p_actor_id uuid, p_actor_key text,
  p_request_id uuid, p_payload jsonb, p_network_key text, p_share_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  result jsonb;
  replayed boolean := false;
  retry_after integer;
  current_hash text;
  thread uuid := (p_payload->>'threadId')::uuid;
  revision_no integer;
  parent uuid;
  target uuid;
  scope_owner uuid;
  creating boolean := p_op IN ('create_thread','create_reply');
  event_no bigint;
  manage_all boolean := coalesce((p_payload->>'manageAll')::boolean, false);
  user_id uuid := CASE WHEN p_actor_kind = 'user' THEN p_actor_id END;
  anonymous_id uuid := CASE WHEN p_actor_kind = 'anonymous' THEN p_actor_id END;
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  IF p_actor_id IS NULL OR (user_id IS NULL AND anonymous_id IS NULL)
    OR (creating AND p_request_id IS NULL) OR length(coalesce(p_actor_key,'')) NOT BETWEEN 3 AND 256
    OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid comment mutation' USING ERRCODE = '22023';
  END IF;

  IF p_op IS NULL OR NOT (creating OR p_op IN (
    'edit_comment','delete_comment','delete_thread','resolve_thread','reopen_thread','relink_anchor'
  )) THEN RAISE EXCEPTION 'invalid comment mutation' USING ERRCODE = '22023'; END IF;

  -- 同一范围共用事件序号，在这里锁一次即可。
  SELECT document_hash, owner_user_id INTO current_hash, scope_owner FROM public.resume_comment_scopes
    WHERE id = p_scope_id AND kind = 'version' AND version_id IS NOT NULL AND archived_at IS NULL
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;

  IF creating THEN
    SELECT jsonb_build_object('threadId',c.thread_id,'commentId',c.id,'revision',t.revision,'eventSeq',c.created_event_seq)
    INTO result FROM public.resume_comments c
    JOIN public.resume_comment_threads t ON t.id = c.thread_id AND t.scope_id = p_scope_id
    WHERE c.author_kind = p_actor_kind AND coalesce(c.author_user_id,c.author_anonymous_id) = p_actor_id
      AND c.client_request_id = p_request_id AND (c.parent_id IS NULL) = (p_op = 'create_thread');
    replayed := FOUND;
  END IF;
  IF NOT replayed THEN
    IF user_id IS DISTINCT FROM scope_owner THEN
      retry_after := public.check_resume_comment_rate_limit(p_actor_key, p_network_key, p_share_id, thread);
      IF retry_after > 0 THEN
        RETURN jsonb_build_object('status', 'rate_limited', 'retryAfterSeconds', retry_after);
      END IF;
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

    event_no := public.next_resume_comment_event_seq(p_scope_id);
    IF creating THEN
      INSERT INTO public.resume_comments(thread_id, parent_id, author_kind, author_user_id, author_anonymous_id, body, client_request_id, created_event_seq)
        VALUES(thread, parent, p_actor_kind, user_id, anonymous_id, p_payload->>'body', p_request_id, event_no)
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

    IF creating THEN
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

CREATE OR REPLACE FUNCTION public.mark_resume_comment_read(
  p_scope_id uuid, p_thread_id uuid, p_actor_kind text, p_actor_id uuid, p_event_seq bigint
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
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
    SELECT least(target, coalesce(max(c.created_event_seq), 0)) INTO target
      FROM public.resume_comment_threads t LEFT JOIN public.resume_comments c
        ON c.thread_id = t.id
      WHERE t.scope_id = p_scope_id AND t.id = p_thread_id AND t.deleted_at IS NULL
      GROUP BY t.id;
    IF NOT FOUND THEN RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002'; END IF;
    PERFORM private.upsert_resume_comment_thread_read_state_v1(p_scope_id, p_thread_id, p_actor_kind, p_actor_id, target);
    SELECT coalesce(max(last_read_event_seq), 0) INTO scope_read FROM public.resume_comment_read_states
      WHERE scope_id = p_scope_id AND principal_kind = p_actor_kind
        AND coalesce(principal_user_id, principal_anonymous_id) = p_actor_id;

    IF EXISTS (
      SELECT FROM public.resume_comments c
      JOIN public.resume_comment_threads t ON t.id = c.thread_id AND t.deleted_at IS NULL
      LEFT JOIN private.resume_comment_thread_read_states r ON r.scope_id = t.scope_id AND r.thread_id = t.id
        AND r.principal_kind = p_actor_kind AND coalesce(r.principal_user_id, r.principal_anonymous_id) = p_actor_id
      WHERE t.scope_id = p_scope_id
        AND c.created_event_seq > greatest(scope_read, r.last_read_event_seq)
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

-- 一次正文同步的定位变化已经在 changes 中返回，只推进一次范围序号。
CREATE OR REPLACE FUNCTION public.sync_live_resume_share_document(
  p_resume_id uuid,
  p_config_updated_at timestamptz,
  p_scope_id uuid,
  p_version_id bigint,
  p_owner_user_id uuid,
  p_snapshot jsonb,
  p_anchor_document jsonb,
  p_document_hash text,
  p_expected_document_revision integer,
  p_projection_reference_date date,
  p_relocations jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
DECLARE
  v_revision integer;
  v_item jsonb;
  v_thread public.resume_comment_threads%ROWTYPE;
  v_event_seq bigint;
  v_changes jsonb := '[]';
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  PERFORM 1 FROM public.resume_config
  WHERE resume_id = p_resume_id AND user_id = p_owner_user_id
    AND current_version_id = p_version_id AND updated_at = p_config_updated_at
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0409', MESSAGE = 'stale_document';
  END IF;

  PERFORM 1 FROM public.resume_config_versions
  WHERE id=p_version_id AND resume_id=p_resume_id AND user_id=p_owner_user_id
    AND status='active' AND document_revision=p_expected_document_revision FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='P0409', MESSAGE='stale_document';
  END IF;

  -- 相同修订只能提交一次。读游标和操作回执不参与正文重定位。
  UPDATE public.resume_comment_scopes
  SET anchor_document=p_anchor_document, document_hash=p_document_hash,
    projection_reference_date=p_projection_reference_date, document_revision=document_revision+1
  WHERE id=p_scope_id AND kind='version' AND version_id=p_version_id
    AND resume_id=p_resume_id AND owner_user_id=p_owner_user_id AND archived_at IS NULL
    AND document_revision=p_expected_document_revision
  RETURNING document_revision INTO v_revision;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='P0409', MESSAGE='stale_document';
  END IF;

  UPDATE public.resume_config_versions
  SET snapshot=p_snapshot, content_hash=p_document_hash, document_revision=v_revision,
    projection_reference_date=p_projection_reference_date, base_updated_at=now()
  WHERE id=p_version_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_relocations)
  LOOP
    IF v_item->>'status'='anchored' AND NOT public.is_valid_resume_comment_anchor_check(v_item->'anchor',p_anchor_document) THEN
      RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='invalid_selection';
    END IF;

    UPDATE public.resume_comment_threads
    SET anchor_status=v_item->>'status',
      anchor=CASE WHEN v_item->>'status'='anchored' THEN v_item->'anchor' ELSE anchor END,
      revision=revision+1,updated_at=now()
    WHERE id=(v_item->>'threadId')::uuid AND scope_id=p_scope_id
      AND resolved_at IS NULL AND deleted_at IS NULL
    RETURNING * INTO v_thread;
    IF NOT FOUND THEN CONTINUE; END IF;
    v_changes := v_changes || jsonb_build_object('id',v_thread.id,'anchor',v_thread.anchor,
      'anchorStatus',v_thread.anchor_status,'revision',v_thread.revision);
  END LOOP;
  v_event_seq := public.next_resume_comment_event_seq(p_scope_id);
  RETURN jsonb_build_object('versionId',p_version_id,'documentRevision',v_revision,
    'documentHash',p_document_hash,'eventSeq',v_event_seq,'changes',v_changes);
END;
$$;

drop function public.append_resume_comment_event(uuid,uuid,text,text,uuid,jsonb);

commit;
