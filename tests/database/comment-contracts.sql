DO $test$
DECLARE
  owner_id uuid := gen_random_uuid();
  guest_id uuid := gen_random_uuid();
  resume uuid := gen_random_uuid();
  version bigint;
  scope uuid;
  sid text := gen_random_uuid()::text;
  host_lease uuid;
  member_lease uuid := gen_random_uuid();
  result jsonb;
  signature text;
BEGIN
  IF to_regprocedure('public.ensure_resume_version_comment_scope(uuid,bigint,jsonb,text,date)') IS NOT NULL
     OR to_regprocedure('public.resolve_resume_comment_access_v1(integer,text,uuid,uuid,uuid,bigint,uuid,uuid,text,text,text,uuid,text,smallint,uuid)') IS NOT NULL
     OR to_regprocedure('public.claim_resume_comment_collaboration_session_v2(text,uuid,uuid,uuid,text,timestamptz,smallint,boolean)') IS NOT NULL THEN
    RAISE EXCEPTION '旧入口仍可被调用';
  END IF;

  FOREACH signature IN ARRAY ARRAY[
    'public.ensure_resume_version_comment_scope(uuid,bigint,jsonb,text,date,bigint)',
    'public.resolve_resume_comment_access_v2(integer,text,uuid,uuid,uuid,bigint,uuid,uuid,text,text,text,uuid,text,smallint,uuid)',
    'public.claim_resume_comment_collaboration_session_v2(text,uuid,uuid,uuid,text,timestamptz,smallint)'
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
  result := public.resolve_resume_comment_access_v2(1, 'owner', owner_id, scope);
  IF result -> 'scope' IS DISTINCT FROM jsonb_build_object(
      'id', scope, 'kind', 'version', 'owner_user_id', owner_id, 'resume_id', resume,
      'version_id', version, 'document_hash', repeat('a',64), 'document_revision', 1,
      'projection_reference_date', current_date, 'next_event_seq', 0, 'archived_at', NULL
    ) THEN
    RAISE EXCEPTION '权限响应缺少必要字段或包含锚点正文';
  END IF;

  BEGIN
    PERFORM public.claim_resume_comment_collaboration_session_v2(
      sid, resume, scope, owner_id, 'editor', now() + interval '8 hours', 1::smallint
    );
    RAISE EXCEPTION '不应新建旧协议协作会话';
  EXCEPTION WHEN SQLSTATE 'P0409' THEN
    IF SQLERRM <> 'upgrade_required' THEN RAISE; END IF;
  END;

  result := public.claim_resume_comment_collaboration_session_v2(
    sid, resume, scope, owner_id, 'editor', now() + interval '8 hours', 2::smallint
  );
  host_lease := (result ->> 'hostLeaseId')::uuid;
  ASSERT NOT public.release_resume_comment_collaboration_member_v2(
    sid, resume, guest_id, member_lease, 2::smallint
  ), '尚未加入的成员无需预先注销';
  PERFORM public.claim_resume_comment_collaboration_member_v2(
    sid, resume, guest_id, member_lease, 2::smallint
  );
  result := public.resolve_resume_comment_access_v2(
    1, 'collaborator', guest_id, scope, resume, version, NULL, NULL, NULL, sid,
    'editor', NULL, NULL, 2::smallint, member_lease
  );
  IF result #>> '{access,canWrite}' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION '有效成员不能写入';
  END IF;

  BEGIN
    PERFORM public.resolve_resume_comment_access_v2(
      1, 'collaborator', guest_id, scope, resume, version, NULL, NULL, NULL, sid,
      'editor', NULL, NULL, 2::smallint, gen_random_uuid()
    );
    RAISE EXCEPTION '错误租约不应获得访问权限';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM public.release_resume_comment_collaboration_member_v2(
    sid, resume, guest_id, member_lease, 2::smallint
  );
  BEGIN
    PERFORM public.bootstrap_resume_comments_with_collaboration_lease_v2(
      1, 'collaborator', guest_id, scope, resume, version, NULL, NULL, NULL, sid,
      'editor', NULL, NULL, 2::smallint, member_lease
    );
    RAISE EXCEPTION '成员退出后仍能加载评论';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  result := public.claim_resume_comment_collaboration_session_v2(
    sid, resume, scope, owner_id, 'editor', now() + interval '9 hours', 2::smallint
  );
  ASSERT (result ->> 'expiresAt')::timestamptz = now() + interval '8 hours'
     AND (result ->> 'hostLeaseId')::uuid = host_lease, '恢复主持不延长或更换权限';
  member_lease := gen_random_uuid();
  PERFORM public.claim_resume_comment_collaboration_member_v2(
    sid, resume, guest_id, member_lease, 2::smallint
  );
  result := public.renew_resume_comment_collaboration_member_v2(
    sid, resume, guest_id, member_lease, 2::smallint
  );
  ASSERT (result ->> 'scopeId')::uuid = scope AND (result ->> 'versionId')::bigint = version
    AND (result ->> 'expiresAt')::timestamptz <= clock_timestamp() + interval '120 seconds',
    '续期应返回所属版本与短期成员凭证';
  ASSERT NOT public.revoke_resume_comment_collaboration_session_v2(
    sid, resume, guest_id, host_lease, 2::smallint
  ), '非房主不可关闭会话';
  ASSERT public.revoke_resume_comment_collaboration_session_v2(
    sid, resume, owner_id, host_lease, 2::smallint
  ), '房主可关闭会话';
  BEGIN
    PERFORM public.renew_resume_comment_collaboration_member_v2(
      sid, resume, guest_id, member_lease, 2::smallint
    );
    RAISE EXCEPTION '会话被关闭后仍能续期';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$test$;
