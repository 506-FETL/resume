DO $test$
DECLARE
  owner_id uuid := gen_random_uuid();
  guest_id uuid := gen_random_uuid();
  link uuid := gen_random_uuid();
  resume uuid := gen_random_uuid();
  version bigint;
  scope uuid;
  sid text := gen_random_uuid()::text;
  member_lease uuid := gen_random_uuid();
  result jsonb;
  signature text;
  creator text := 'user:' || owner_id;
  visitor text := 'user:' || guest_id;
  operation uuid := gen_random_uuid();
  payload jsonb;
  thread_a uuid;
  thread_b uuid;
  parent uuid;
  reply uuid;
  config_time timestamptz;
  seen bigint;
BEGIN
  IF to_regprocedure('public.ensure_resume_version_comment_scope(uuid,bigint,jsonb,text,date)') IS NOT NULL
     OR to_regprocedure('public.resolve_resume_comment_access_v1(integer,text,uuid,uuid,uuid,bigint,uuid,uuid,text,text,text,uuid,text,smallint,uuid)') IS NOT NULL
     OR to_regprocedure('public.claim_resume_comment_collaboration_session_v2(text,uuid,uuid,uuid,text,timestamptz,smallint,boolean)') IS NOT NULL THEN
    RAISE EXCEPTION '旧入口仍可被调用';
  END IF;

  FOREACH signature IN ARRAY ARRAY[
    'public.create_resume_comment_anonymous_identity_v2(uuid,bigint,uuid,text)',
    'public.execute_resume_comment_mutation_v1(text,uuid,text,uuid,text,uuid,jsonb,text,uuid)',
    'public.mark_resume_comment_read(uuid,uuid,text,uuid,bigint)',
    'public.ensure_resume_version_comment_scope(uuid,bigint,jsonb,text,date,bigint)',
    'public.resume_comment_context(text,text,uuid,uuid,uuid,bigint,uuid,uuid,text,text,uuid,text,uuid)',
    'public.sync_live_resume_share_document(uuid,timestamptz,uuid,bigint,uuid,jsonb,jsonb,text,integer,date,jsonb)',
    'public.claim_resume_comment_collaboration_member_v2(text,uuid,uuid,uuid)',
    'public.release_resume_comment_collaboration_member_v2(text,uuid,uuid,uuid)',
    'public.claim_resume_comment_collaboration_session_v2(text,uuid,uuid,uuid,text,timestamptz)'
  ] LOOP
    IF has_function_privilege('anon', signature, 'EXECUTE')
       OR has_function_privilege('authenticated', signature, 'EXECUTE')
       OR NOT has_function_privilege('service_role', signature, 'EXECUTE') THEN
      RAISE EXCEPTION '服务端权限异常 %', signature;
    END IF;
  END LOOP;

  INSERT INTO auth.users (id) VALUES (owner_id), (guest_id);
  INSERT INTO public.resume_config (user_id, resume_id) VALUES (owner_id, resume);
  SELECT current_version_id INTO version FROM public.resume_config WHERE resume_id = resume;

  BEGIN
    PERFORM public.ensure_resume_version_comment_scope(
      owner_id, version, '{"nodes":[]}', repeat('a', 64), current_date, 2
    );
    RAISE EXCEPTION '错误修订号不应创建评论范围';
  EXCEPTION WHEN SQLSTATE 'P0409' THEN
    IF SQLERRM <> 'stale_document' THEN RAISE; END IF;
  END;

  scope := public.ensure_resume_version_comment_scope(
    owner_id, version, '{"nodes":[]}', repeat('a', 64), current_date, 1
  );
  INSERT INTO public.resume_shares (id,resume_id,user_id,token,snapshot,template_manifest,version_id,allow_comments,purpose)
    VALUES(link,resume,owner_id,repeat('f',64),'{}','{}',version,true,'review');
  result := public.create_resume_comment_anonymous_identity_v2(link,version,scope,repeat('b',64));
  ASSERT result->>'anonymousId' IS NOT NULL AND result = public.create_resume_comment_anonymous_identity_v2(link,version,scope,repeat('b',64)),
    '重复注册同一个匿名密钥产生了第二个身份';
  UPDATE public.resume_shares SET allow_comments=false WHERE id=link;
  BEGIN
    PERFORM public.create_resume_comment_anonymous_identity_v2(link,version,scope,repeat('b',64));
    RAISE EXCEPTION '已关闭评论不允许再登记身份';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  result := public.resume_comment_context('mark_read', 'owner', owner_id, scope);
  IF result -> 'scope' IS DISTINCT FROM jsonb_build_object(
      'id', scope, 'kind', 'version', 'owner_user_id', owner_id, 'resume_id', resume,
      'version_id', version, 'document_hash', repeat('a',64), 'document_revision', 1,
      'projection_reference_date', current_date, 'next_event_seq', 0, 'archived_at', NULL
    ) THEN
    RAISE EXCEPTION '权限响应缺少必要字段或包含锚点正文';
  END IF;

  result := public.resume_comment_context('bootstrap_scope','owner',owner_id,scope);
  ASSERT NOT (result->'bootstrap' ?| ARRAY['counts','accessibleScopes','version']);
  ASSERT result#>>'{bootstrap,scope,id}'=scope::text AND result#>'{bootstrap,threads}'='[]'::jsonb;
  result := public.resume_comment_context('sync_working_document','owner',owner_id,scope);
  ASSERT result#>>'{working,snapshot,updated_at}' IS NOT NULL AND result#>'{working,threads}'='[]'::jsonb;

  ASSERT to_regprocedure('public.execute_resume_version_comment_write(text,uuid,text,uuid,text,uuid,jsonb)') IS NULL;
  UPDATE public.resume_comment_scopes SET anchor_document =
    '{"nodes":[{"nodeKey":"summary","text":"简介","blocks":[{"ordinal":0,"startGraphemeOffset":0,"endGraphemeOffset":2}]}]}'
    WHERE id = scope;
  payload := jsonb_build_object(
    'documentHash', repeat('a',64), 'body', '第一条',
    'anchor', jsonb_build_object('nodeKey','summary','exactQuote','简介','blockOrdinal',0,
      'startGraphemeOffset',0,'endGraphemeOffset',2,'createdAtContentHash',repeat('a',64))
  );
  BEGIN
    PERFORM public.execute_resume_comment_mutation_v1('create_thread',scope,'user',owner_id,creator,
      operation,payload || jsonb_build_object('documentHash', repeat('b',64)),'local');
    RAISE EXCEPTION '过期正文不应创建评论';
  EXCEPTION WHEN SQLSTATE 'P0409' THEN ASSERT SQLERRM = 'stale_document';
  END;

  result := public.execute_resume_comment_mutation_v1('create_thread',scope,'user',owner_id,creator,operation,payload,'local');
  thread_a := (result #>> '{data,threadId}')::uuid;
  parent := (result #>> '{data,commentId}')::uuid;
  ASSERT (SELECT client_request_id FROM public.resume_comments WHERE id = parent) = operation;
  ASSERT NOT (result->'data' ?| ARRAY['counts','event','comment']), '单次写入只需回读对应讨论';
  ASSERT result#>>'{data,thread,comments,0,id}'=parent::text;
  result := public.execute_resume_comment_mutation_v1('create_thread',scope,'user',owner_id,creator,operation,payload,'local');
  ASSERT (result ->> 'replayed')::boolean AND (result #>> '{data,threadId}')::uuid = thread_a;
  result := public.execute_resume_comment_mutation_v1('create_thread',scope,'user',owner_id,creator,gen_random_uuid(),payload,'local');
  thread_b := (result #>> '{data,threadId}')::uuid;
  ASSERT result #>> '{data,eventSeq}' = '2', '重试不能再写一次事件';
  ASSERT NOT EXISTS (SELECT FROM public.resume_comment_read_states WHERE scope_id = scope);
  ASSERT (SELECT count(*) FROM private.resume_comment_thread_read_states WHERE scope_id = scope) = 2;

  result := public.mark_resume_comment_read(scope,thread_a,'user',guest_id,1);
  ASSERT result ->> 'scopeLastReadEventSeq' = '0', '其他未读线程不能消失';
  result := public.mark_resume_comment_read(scope,thread_b,'user',guest_id,2);
  ASSERT result ->> 'scopeLastReadEventSeq' = '2';
  result := public.mark_resume_comment_read(scope,NULL,'user',guest_id,1);
  ASSERT result ->> 'scopeLastReadEventSeq' = '2', '较晚到达的旧游标不能回退';
  ASSERT to_regclass('public.resume_comment_requests') IS NULL;
  ASSERT NOT EXISTS (SELECT FROM pg_proc WHERE prosrc LIKE '%resume_comment_requests%' AND proname<>'cleanup_expired_data'),
    '旧回执函数还可以被调用';

  payload := jsonb_build_object('threadId',thread_a,'parentCommentId',parent,'body','回复');
  BEGIN
    PERFORM public.execute_resume_comment_mutation_v1('create_reply',scope,'user',guest_id,visitor,
      gen_random_uuid(),payload || jsonb_build_object('threadId',thread_b),'local');
    RAISE EXCEPTION '不能跨线程回复';
  EXCEPTION WHEN check_violation THEN ASSERT SQLERRM = 'reply parent must belong to the same thread';
  END;
  operation := gen_random_uuid();
  result := public.execute_resume_comment_mutation_v1('create_reply',scope,'user',guest_id,visitor,operation,payload,'local');
  reply := (result #>> '{data,commentId}')::uuid;
  ASSERT (SELECT parent_id FROM public.resume_comments WHERE id = reply) = parent;
  result := public.execute_resume_comment_mutation_v1('create_reply',scope,'user',guest_id,visitor,operation,payload,'local');
  ASSERT (result ->> 'replayed')::boolean AND result #>> '{data,commentId}' = reply::text;
  -- 别人已回复时，追加和编辑其他评论都不依赖整个讨论的修订。
  payload := payload || jsonb_build_object('parentCommentId',reply);
  result := public.execute_resume_comment_mutation_v1('create_reply',scope,'user',owner_id,creator,gen_random_uuid(),payload,'local');
  ASSERT (SELECT parent_id FROM public.resume_comments WHERE id = (result #>> '{data,commentId}')::uuid) = reply;
  payload := payload || jsonb_build_object('commentId',reply,'expectedUpdatedAt',(select updated_at from public.resume_comments where id=reply),'body','修改回复');
  BEGIN
    PERFORM public.execute_resume_comment_mutation_v1('edit_comment',scope,'user',owner_id,creator,NULL,payload,'local');
    RAISE EXCEPTION '没有管理权限不能改写他人的回复';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  result := public.execute_resume_comment_mutation_v1('edit_comment',scope,'user',guest_id,visitor,NULL,payload,'local');
  ASSERT (SELECT client_request_id FROM public.resume_comments WHERE id = reply) = operation,
    '编辑不需要操作号，保留创建凭据';
  payload := payload || jsonb_build_object('expectedUpdatedAt', now() - interval '1 minute');
  BEGIN
    PERFORM public.execute_resume_comment_mutation_v1('edit_comment',scope,'user',guest_id,visitor,NULL,payload,'local');
    RAISE EXCEPTION '过期编辑不能重放';
  EXCEPTION WHEN SQLSTATE 'P0409' THEN ASSERT SQLERRM = 'stale_revision';
  END;
  ASSERT result#>'{data,thread,comments}' @> jsonb_build_array(jsonb_build_object('id',reply,'body','修改回复'));
  ASSERT (SELECT last_read_event_seq FROM public.resume_comment_read_states
    WHERE scope_id = scope AND principal_user_id = guest_id) = 2, '写单条回复不推进范围已读';

  result := public.resume_comment_context('bootstrap_scope','owner',owner_id,scope);
  ASSERT result#>'{bootstrap,threadReadStates}' @> jsonb_build_array(jsonb_build_object(
    'threadId',thread_a,'latestCommentEventSeq',4,'unread',false)), '编辑不影响最后回复的序号';
  ASSERT NOT EXISTS (SELECT FROM public.resume_comment_events WHERE scope_id = scope);
  FOR i IN 1..7 LOOP
    result := public.execute_resume_comment_mutation_v1('create_reply',scope,'user',owner_id,creator,
      gen_random_uuid(),jsonb_build_object('threadId',thread_a,'parentCommentId',parent,'body','补充'),'local');
    ASSERT result->>'status'='ok', '房主连续处理自己的讨论不受访客限流';
  END LOOP;

  payload := jsonb_build_object('threadId',thread_b);
  BEGIN
    PERFORM public.execute_resume_comment_mutation_v1('resolve_thread',scope,'user',guest_id,visitor,NULL,payload,'local');
    RAISE EXCEPTION '访客不能关闭他人的讨论';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM public.execute_resume_comment_mutation_v1('resolve_thread',scope,'user',owner_id,creator,NULL,payload,'local');
  ASSERT (SELECT resolved_by_id FROM public.resume_comment_threads WHERE id = thread_b) = owner_id;
  PERFORM public.execute_resume_comment_mutation_v1('reopen_thread',scope,'user',owner_id,creator,NULL,payload,'local');
  ASSERT (SELECT resolved_at IS NULL AND resolved_by_id IS NULL FROM public.resume_comment_threads WHERE id = thread_b);
  payload := payload || jsonb_build_object('expectedRevision',3,'documentHash',repeat('a',64),
    'anchor',(SELECT anchor FROM public.resume_comment_threads WHERE id = thread_b),'originalPageIndex',2);
  PERFORM public.execute_resume_comment_mutation_v1('relink_anchor',scope,'user',owner_id,creator,NULL,payload,'local');
  ASSERT (SELECT original_page_index FROM public.resume_comment_threads WHERE id = thread_b) = 2;
  BEGIN
    PERFORM public.execute_resume_comment_mutation_v1('delete_thread',scope,'user',owner_id,creator,NULL,payload,'local');
    RAISE EXCEPTION '没有管理权限不能整串删除';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  PERFORM public.execute_resume_comment_mutation_v1('delete_thread',scope,'user',owner_id,creator,NULL,payload || '{"manageAll":true}','local');
  ASSERT (SELECT deleted_at IS NOT NULL AND revision = 5 FROM public.resume_comment_threads WHERE id = thread_b);

  ASSERT to_regprocedure('public.claim_resume_comment_collaboration_session_v2(text,uuid,uuid,uuid,text,timestamptz,smallint)') IS NULL;
  ASSERT public.revoke_resume_comment_collaboration_session_v2(sid,resume,owner_id),
    '已过期且清理的会话应视为已关闭';

  result := public.claim_resume_comment_collaboration_session_v2(
    sid, resume, scope, owner_id, 'editor', now() + interval '8 hours'
  );
  ASSERT NOT public.release_resume_comment_collaboration_member_v2(
    sid, resume, guest_id, member_lease
  ), '尚未加入的成员无需预先注销';
  PERFORM public.claim_resume_comment_collaboration_member_v2(
    sid, resume, guest_id, member_lease
  );
  result := public.resume_comment_context(
    'create_reply', 'collaborator', guest_id, scope, resume, version, NULL, NULL, sid,
    'editor', NULL, NULL, member_lease
  );
  IF result #>> '{access,canWrite}' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION '有效成员不能写入';
  END IF;

  BEGIN
    PERFORM public.resume_comment_context(
      'create_reply', 'collaborator', guest_id, scope, resume, version, NULL, NULL, sid,
      'editor', NULL, NULL, gen_random_uuid()
    );
    RAISE EXCEPTION '错误租约不应获得访问权限';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  UPDATE public.resume_comment_scopes SET archived_at = now() WHERE id = scope;
  BEGIN
    PERFORM public.resume_comment_context(
      'bootstrap_scope', 'collaborator', guest_id, scope, resume, version, NULL, NULL, sid,
      'editor', NULL, NULL, member_lease
    );
    RAISE EXCEPTION '已归档评论范围不应允许协作者访问';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.resume_comment_scopes SET archived_at = NULL WHERE id = scope;

  PERFORM public.release_resume_comment_collaboration_member_v2(
    sid, resume, guest_id, member_lease
  );
  BEGIN
    PERFORM public.resume_comment_context(
      'bootstrap_scope', 'collaborator', guest_id, scope, resume, version, NULL, NULL, sid,
      'editor', NULL, NULL, member_lease
    );
    RAISE EXCEPTION '成员退出后仍能加载评论';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  result := public.claim_resume_comment_collaboration_session_v2(
    sid, resume, scope, owner_id, 'editor', now() + interval '9 hours'
  );
  ASSERT (result ->> 'expiresAt')::timestamptz = now() + interval '8 hours'
    , '恢复主持不延长或更换权限';
  member_lease := gen_random_uuid();
  result := public.claim_resume_comment_collaboration_member_v2(
    sid, resume, guest_id, member_lease
  );
  ASSERT (result ->> 'scopeId')::uuid = scope AND (result ->> 'versionId')::bigint = version
    AND (result ->> 'expiresAt')::timestamptz = now() + interval '8 hours',
    '加入应返回所属版本与当前成员身份';
  ASSERT NOT public.revoke_resume_comment_collaboration_session_v2(
    sid, resume, guest_id
  ), '非房主不可关闭会话';
  ASSERT public.revoke_resume_comment_collaboration_session_v2(
    sid, resume, owner_id
  ), '房主可关闭会话';
  BEGIN
    PERFORM public.claim_resume_comment_collaboration_member_v2(
      sid, resume, guest_id, member_lease
    );
    RAISE EXCEPTION '会话被关闭后仍能加入';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  -- 正文重定位既不推进读游标，也不因重复提交再写一份快照。
  SELECT last_read_event_seq INTO seen FROM public.resume_comment_read_states
    WHERE scope_id=scope AND principal_user_id=guest_id;
  result := public.resume_comment_context('sync_working_document','owner',owner_id,scope);
  config_time := (result#>>'{working,snapshot,updated_at}')::timestamptz;
  result := public.sync_live_resume_share_document(
    resume,config_time,scope,version,owner_id,(result#>'{working,snapshot}')-'updated_at',
    '{"nodes":[]}',repeat('b',64),1,current_date,'[]');
  ASSERT NOT EXISTS (SELECT FROM public.resume_comment_events WHERE scope_id = scope);
  ASSERT result->>'documentRevision'='2' AND result->'changes'='[]'::jsonb;
  BEGIN
    PERFORM public.sync_live_resume_share_document(
      resume,config_time,scope,version,owner_id,'{}','{"nodes":[]}',repeat('c',64),1,current_date,'[]');
    RAISE EXCEPTION '过期的重定位覆盖了已写入的文档';
  EXCEPTION WHEN SQLSTATE 'P0409' THEN ASSERT SQLERRM='stale_document';
  END;
  ASSERT (SELECT last_read_event_seq FROM public.resume_comment_read_states
    WHERE scope_id=scope AND principal_user_id=guest_id)=seen;
END;
$test$;
