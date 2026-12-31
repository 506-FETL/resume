BEGIN;
-- release: maintenance

DROP FUNCTION public.bootstrap_resume_comments_with_collaboration_lease_v2(integer,text,uuid,uuid,uuid,bigint,uuid,uuid,text,text,text,uuid,text,smallint,uuid),
  public.bootstrap_resume_comments_v1(integer,text,uuid,uuid,uuid,bigint,uuid,uuid,text,text,text,uuid,text),
  public.resolve_resume_comment_access_v2(integer,text,uuid,uuid,uuid,bigint,uuid,uuid,text,text,text,uuid,text,smallint,uuid);
DROP FUNCTION IF EXISTS public.get_resume_comment_thread_counts(uuid);
DROP FUNCTION public.sync_live_resume_share_document(uuid,timestamptz,uuid,bigint,uuid,jsonb,jsonb,text,integer,date,jsonb,text,uuid),
  public.sync_resume_version_comment_document_v3(uuid,bigint,uuid,jsonb,jsonb,text,integer,date,jsonb,text,uuid),
  public.sync_resume_version_comment_document_without_read_cursor_v1(uuid,bigint,uuid,jsonb,jsonb,text,integer,date,jsonb,text,uuid);
DROP FUNCTION IF EXISTS public.sync_resume_version_comment_document_pre_lock_order_v1(uuid,bigint,uuid,jsonb,jsonb,text,integer,date,jsonb,text,uuid);

-- 首次读取一次返回讨论、已读位置和实际参与人。仅提供当前版本，界面从讨论本身筛选计数。
CREATE OR REPLACE FUNCTION private.build_resume_comment_bootstrap_v1(
  p_access jsonb
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH
  access_values AS MATERIALIZED (
    SELECT
      (p_access ->> 'scopeId')::uuid AS scope_id,
      (p_access ->> 'versionId')::bigint AS version_id,
      p_access ->> 'actorKind' AS actor_kind,
      (p_access ->> 'actorId')::uuid AS actor_id
  ),
  scope_row AS MATERIALIZED (
    SELECT scopes.*
    FROM public.resume_comment_scopes AS scopes
    JOIN access_values AS access ON access.scope_id = scopes.id
    WHERE scopes.kind = 'version'
      AND scopes.archived_at IS NULL
      AND scopes.version_id = access.version_id
  ),
  scope_payload AS MATERIALIZED (
    SELECT jsonb_build_object(
      'id', scopes.id,
      'kind', scopes.kind,
      'owner_user_id', scopes.owner_user_id,
      'resume_id', scopes.resume_id,
      'version_id', scopes.version_id,
      'history_version_id', scopes.history_version_id,
      'share_release_id', scopes.share_release_id,
      'anchor_document', jsonb_build_object(
        'nodes', coalesce((
          SELECT jsonb_agg(
            jsonb_build_object('nodeKey', nodes.value ->> 'nodeKey', 'nodeTextHash', nodes.value ->> 'nodeTextHash')
            ORDER BY nodes.ordinality
          )
          FROM jsonb_array_elements(scopes.anchor_document -> 'nodes')
            WITH ORDINALITY AS nodes(value, ordinality)
        ), '[]'::jsonb)
      ),
      'document_hash', scopes.document_hash,
      'document_revision', scopes.document_revision,
      'projection_reference_date', scopes.projection_reference_date,
      'next_event_seq', scopes.next_event_seq,
      'archived_at', scopes.archived_at
    ) AS value
    FROM scope_row AS scopes
  ),
  thread_rows AS MATERIALIZED (
    SELECT
      threads.id,
      threads.scope_id,
      threads.anchor,
      threads.anchor_status,
      threads.original_page_index,
      threads.revision,
      threads.resolved_at,
      threads.resolved_by_kind,
      threads.resolved_by_id,
      threads.last_activity_at,
      threads.created_at,
      threads.updated_at
    FROM public.resume_comment_threads AS threads
    JOIN access_values AS access ON access.scope_id = threads.scope_id
    WHERE threads.deleted_at IS NULL
  ),
  comment_rows AS MATERIALIZED (
    SELECT
      comments.id,
      comments.thread_id,
      comments.parent_id,
      comments.author_kind,
      comments.author_user_id,
      comments.author_anonymous_id,
      comments.body,
      comments.edited_at,
      comments.deleted_at,
      comments.created_at,
      comments.updated_at
    FROM public.resume_comments AS comments
    JOIN thread_rows AS threads ON threads.id = comments.thread_id
  ),
  comment_groups AS MATERIALIZED (
    SELECT
      comments.thread_id,
      jsonb_agg(
        jsonb_build_object(
          'id', comments.id,
          'thread_id', comments.thread_id,
          'parent_id', comments.parent_id,
          'author_kind', comments.author_kind,
          'author_user_id', comments.author_user_id,
          'author_anonymous_id', comments.author_anonymous_id,
          'body', comments.body,
          'edited_at', comments.edited_at,
          'deleted_at', comments.deleted_at,
          'created_at', comments.created_at,
          'updated_at', comments.updated_at
        ) ORDER BY comments.created_at ASC, comments.id ASC
      ) AS value
    FROM comment_rows AS comments
    GROUP BY comments.thread_id
  ),
  thread_payload_rows AS MATERIALIZED (
    SELECT
      threads.id,
      threads.last_activity_at,
      jsonb_build_object(
        'id', threads.id,
        'scope_id', threads.scope_id,
        'anchor', threads.anchor,
        'anchor_status', threads.anchor_status,
        'original_page_index', threads.original_page_index,
        'revision', threads.revision,
        'resolved_at', threads.resolved_at,
        'resolved_by_kind', threads.resolved_by_kind,
        'resolved_by_id', threads.resolved_by_id,
        'last_activity_at', threads.last_activity_at,
        'created_at', threads.created_at,
        'updated_at', threads.updated_at,
        'comments', coalesce(comments.value, '[]'::jsonb)
      ) AS value
    FROM thread_rows AS threads
    LEFT JOIN comment_groups AS comments ON comments.thread_id = threads.id
  ),
  threads_payload AS (
    SELECT coalesce(
      jsonb_agg(
        threads.value
        ORDER BY threads.last_activity_at DESC, threads.id ASC
      ),
      '[]'::jsonb
    ) AS value
    FROM thread_payload_rows AS threads
  ),
  profile_user_ids AS MATERIALIZED (
    SELECT comments.author_user_id AS user_id
    FROM comment_rows AS comments
    WHERE comments.author_kind = 'user'
      AND comments.author_user_id IS NOT NULL
    UNION
    SELECT threads.resolved_by_id AS user_id
    FROM thread_rows AS threads
    WHERE threads.resolved_by_kind = 'user'
      AND threads.resolved_by_id IS NOT NULL
  ),
  profiles_payload AS (
    SELECT coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', profiles.id,
          'full_name', profiles.full_name,
          'avatar_url', profiles.avatar_url
        ) ORDER BY profiles.id ASC
      ),
      '[]'::jsonb
    ) AS value
    FROM profile_user_ids AS authors
    JOIN public.profiles AS profiles ON profiles.id = authors.user_id
  ),
  read_cursor AS (
    SELECT CASE access.actor_kind
      WHEN 'user' THEN coalesce((
        SELECT states.last_read_event_seq
        FROM public.resume_comment_read_states AS states
        WHERE states.scope_id = access.scope_id
          AND states.principal_kind = 'user'
          AND states.principal_user_id = access.actor_id
      ), 0)
      WHEN 'anonymous' THEN coalesce((
        SELECT states.last_read_event_seq
        FROM public.resume_comment_read_states AS states
        WHERE states.scope_id = access.scope_id
          AND states.principal_kind = 'anonymous'
          AND states.principal_anonymous_id = access.actor_id
      ), 0)
      ELSE 0
    END AS value
    FROM access_values AS access
  ),
  valid_share_count AS (
    SELECT count(*) AS value
    FROM public.resume_shares AS shares
    JOIN public.resume_share_releases AS releases
      ON releases.id = shares.current_release_id
     AND releases.share_id = shares.id
    JOIN access_values AS access ON access.version_id = shares.version_id
    JOIN scope_row AS scopes ON scopes.resume_id = shares.resume_id
    WHERE shares.archived_at IS NULL
      AND shares.is_active
      AND (shares.expires_at IS NULL OR shares.expires_at > now())
  ),
  version_payload AS MATERIALIZED (
    SELECT jsonb_build_object(
      'id', versions.id,
      'version_no', versions.version_no,
      'version_name', versions.version_name,
      'milestone_name', versions.milestone_name,
      'status', versions.status,
      'content_hash', versions.content_hash,
      'document_revision', versions.document_revision,
      'projection_reference_date', versions.projection_reference_date,
      'shared_link_count', shares.value
    ) AS value
    FROM public.resume_config_versions AS versions
    JOIN access_values AS access ON access.version_id = versions.id
    JOIN scope_row AS scopes
      ON scopes.version_id = versions.id
     AND scopes.resume_id = versions.resume_id
     AND scopes.owner_user_id = versions.user_id
    CROSS JOIN valid_share_count AS shares
  )
  SELECT jsonb_build_object(
    'status', 'ok',
    'access', p_access,
    'bootstrap', jsonb_build_object(
      'scope', scopes.value,
      'version', versions.value,
      'threads', threads.value,
      'profiles', profiles.value,
      'lastReadEventSeq', cursor.value,
      'threadReadStates', private.build_resume_comment_thread_read_states_v1(p_access)
    ),
    'eventSeq', (scopes.value ->> 'next_event_seq')::bigint
  )
  FROM scope_payload AS scopes
  CROSS JOIN version_payload AS versions
  CROSS JOIN threads_payload AS threads
  CROSS JOIN profiles_payload AS profiles
  CROSS JOIN read_cursor AS cursor;
$$;

DROP FUNCTION private.build_resume_comment_bootstrap_without_thread_reads_v1(jsonb);

CREATE OR REPLACE FUNCTION public.resume_comment_context(
  p_op text,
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
  v_result jsonb;
  v_policy jsonb;
  v_body jsonb;
BEGIN
  PERFORM public.assert_resume_comment_service_role();
  IF p_access_kind = 'collaborator' THEN
    PERFORM private.assert_resume_comment_collaboration_lease_v1(
      p_session_id, p_resume_id, p_scope_id, p_user_id, p_collaborator_role, 2::smallint, p_member_lease_id
    );
  ELSIF p_access_kind NOT IN ('owner', 'share') OR p_access_kind IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'unauthorized';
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

  v_access := v_access - 'legacyAnonymousId';
  IF p_op = 'bootstrap_scope' THEN
    v_result := private.build_resume_comment_bootstrap_v1(v_access);
  ELSE
    v_result := jsonb_build_object('status', 'ok', 'access', v_access, 'scope', to_jsonb(v_scope));
  END IF;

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
    SELECT jsonb_build_object('purpose', purpose,'allow_comments',allow_comments,
      'show_phone',show_phone,'show_email',show_email)
    INTO v_policy FROM public.resume_shares
    WHERE id=p_share_id AND current_release_id=p_release_id AND version_id=p_version_id
      AND is_active AND archived_at IS NULL;
    IF v_policy IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'P0404', MESSAGE = 'share_unavailable';
    END IF;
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

REVOKE ALL ON FUNCTION public.resume_comment_context(
  text, text, uuid, uuid, uuid, bigint, uuid, uuid, text, text, text, uuid, text, uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resume_comment_context(
  text, text, uuid, uuid, uuid, bigint, uuid, uuid, text, text, text, uuid, text, uuid
) TO service_role;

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
    PERFORM public.append_resume_comment_event(
      p_scope_id, v_thread.id,
      CASE WHEN v_thread.anchor_status='anchored' THEN 'anchor_moved' ELSE 'anchor_detached' END,
      'system',p_owner_user_id, jsonb_build_object('contextChanged',v_item->'contextChanged','reason',v_item->'reason'));
  END LOOP;
  v_event_seq := public.append_resume_comment_event(p_scope_id,NULL,'document_synced','user',
    p_owner_user_id,jsonb_build_object('versionId',p_version_id,'documentRevision',v_revision));
  RETURN jsonb_build_object('versionId',p_version_id,'documentRevision',v_revision,
    'documentHash',p_document_hash,'eventSeq',v_event_seq,'changes',v_changes);
END;
$$;

REVOKE ALL ON FUNCTION public.sync_live_resume_share_document(uuid,timestamptz,uuid,bigint,uuid,jsonb,jsonb,text,integer,date,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_live_resume_share_document(uuid,timestamptz,uuid,bigint,uuid,jsonb,jsonb,text,integer,date,jsonb) TO service_role;

COMMIT;
