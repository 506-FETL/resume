begin;
-- release: maintenance

-- 设置与归档直接返回本次写入的公开字段。口令仅保留在库内。
CREATE OR REPLACE FUNCTION public.save_share_settings(
  p_owner_id uuid, p_share_id uuid, p_expected_revision bigint, p_patch jsonb,
  p_activation_operation_id uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  activating boolean := p_activation_operation_id IS NOT NULL;
  result jsonb;
BEGIN
  IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR p_patch = '{}'::jsonb
     OR p_patch - ARRAY['label','expires_at','show_phone','show_email','allow_comments','password_hash'] <> '{}'::jsonb
     OR (activating AND (p_patch - 'password_hash' <> '{}'::jsonb
         OR nullif(btrim(p_patch->>'password_hash'),'') IS NULL OR p_expected_revision IS DISTINCT FROM 0)) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_share_settings';
  END IF;
  IF activating THEN
    PERFORM private.lock_pending_share(p_owner_id, p_share_id, p_activation_operation_id);
  END IF;

  UPDATE public.resume_shares AS s SET
    label = CASE WHEN p_patch ? 'label' THEN p_patch->>'label' ELSE s.label END,
    expires_at = CASE WHEN p_patch ? 'expires_at' THEN (p_patch->>'expires_at')::timestamptz ELSE s.expires_at END,
    show_phone = coalesce((p_patch->>'show_phone')::boolean, s.show_phone),
    show_email = coalesce((p_patch->>'show_email')::boolean, s.show_email),
    allow_comments = coalesce((p_patch->>'allow_comments')::boolean, s.allow_comments),
    password_hash = CASE WHEN p_patch ? 'password_hash' THEN p_patch->>'password_hash' ELSE s.password_hash END,
    is_active = activating OR s.is_active
  WHERE s.id = p_share_id AND s.user_id = p_owner_id AND s.archived_at IS NULL
    AND s.settings_revision = p_expected_revision
    AND (NOT activating OR (s.password_pending AND NOT s.is_active))
    AND NOT (s.password_pending AND p_patch ? 'password_hash' AND p_patch->>'password_hash' IS NULL)
  RETURNING jsonb_build_object(
    'current_release_id', s.current_release_id, 'version_id', s.version_id,
    'label', s.label, 'expires_at', s.expires_at, 'updated_at', s.updated_at,
    'show_phone', s.show_phone, 'show_email', s.show_email, 'has_password', s.has_password,
    'is_active', s.is_active, 'allow_comments', s.allow_comments, 'settings_revision', s.settings_revision
  ) INTO result;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'share_settings_conflict';
  END IF;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.change_share_state(
  p_share_id uuid, p_expected_revision bigint, p_action text,
  p_operation_id uuid DEFAULT NULL, p_require_password boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  actor uuid := auth.uid();
  link public.resume_shares%ROWTYPE;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'authentication required';
  END IF;
  IF p_action = 'cancel_pending' THEN
    PERFORM private.lock_pending_share(actor, p_share_id, p_operation_id);
  END IF;
  SELECT * INTO link FROM public.resume_shares WHERE id = p_share_id AND user_id = actor FOR UPDATE;
  IF NOT FOUND OR link.settings_revision IS DISTINCT FROM p_expected_revision
     OR (link.archived_at IS NOT NULL AND p_action IS DISTINCT FROM 'delete') THEN
    RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'share_settings_conflict';
  END IF;
  IF p_action = 'archive' THEN
    PERFORM public.archive_resume_share(p_share_id, actor);
    SELECT * INTO STRICT link FROM public.resume_shares WHERE id = p_share_id AND user_id = actor;
    RETURN jsonb_build_object('archived_at', link.archived_at, 'updated_at', link.updated_at,
      'is_active', link.is_active, 'settings_revision', link.settings_revision);
  ELSIF p_action IN ('delete','cancel_pending') THEN
    IF p_action = 'cancel_pending' AND
       (link.settings_revision <> 0 OR NOT link.password_pending OR link.is_active) THEN
      RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'share_settings_conflict';
    END IF;
    PERFORM public.delete_resume_share_permanently(p_share_id, actor);
  ELSIF p_action IN ('enable','disable') THEN
    IF p_action = 'enable' AND p_require_password AND NOT link.has_password THEN
      -- 仅接管用户尝试启用的旧停用链接。抛出异常会回滚这次接管。
      IF link.is_active THEN
        RAISE EXCEPTION USING ERRCODE = 'PS401', MESSAGE = 'password_required';
      END IF;
      IF NOT link.password_pending THEN
        UPDATE public.resume_shares SET password_pending = true
        WHERE id = link.id RETURNING * INTO link;
      END IF;
      RETURN jsonb_build_object(
        'id', link.id, 'is_active', link.is_active, 'password_pending', link.password_pending,
        'settings_revision', link.settings_revision
      );
    END IF;
    UPDATE public.resume_shares SET is_active = (p_action = 'enable')
    WHERE id = link.id RETURNING * INTO link;
    RETURN jsonb_build_object(
      'is_active', link.is_active, 'has_password', link.has_password,
      'updated_at', link.updated_at, 'view_count', link.view_count,
      'last_viewed_at', link.last_viewed_at, 'settings_revision', link.settings_revision
    );
  ELSE
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid share action';
  END IF;
  RETURN jsonb_build_object('id', p_share_id);
END;
$$;

-- 旧页面的两个 tracked RPC 仍按 auth.uid() 验证账号并绑定检查点，未跟踪的底层入口不对客户端开放。
-- 旧页面退出、剩余冻结与待设密操作已处理后，移除两个 tracked RPC、对应底层函数及旧冻结回执表。
REVOKE EXECUTE ON FUNCTION public.create_resume_share_release, public.publish_resume_share_release,
  public.freeze_share_version FROM PUBLIC, anon, authenticated;

-- 旧页面直接建链。沿用 Edge 的账户计数，在原函数身份校验之后、建链之前限流。
-- 保留原有的 26 个参数、权限与检查点提交逻辑，核对和确认已完成操作不计次数。
DO $legacy$
DECLARE
  original text := pg_get_functiondef('public.create_resume_share_release_tracked'::regproc);
  create_link constant text := 'created_id := public.create_resume_share_release(';
BEGIN
  IF strpos(original,create_link) = 0 THEN
    RAISE EXCEPTION 'unexpected legacy share creation function';
  END IF;
  EXECUTE replace(original,create_link,$limit$
  IF public.consume_resume_share_owner_write(actor,30,60,60) IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE='PT429', MESSAGE='rate_limited';
  END IF;
  $limit$ || create_link);
END
$legacy$;

INSERT INTO private.share_creation_checkpoints(user_id, operation_id, resume_id, target_kind, acknowledged_at)
SELECT f.user_id, f.operation_id, f.resume_id, 'freeze', now()
FROM private.share_freeze_receipts f JOIN public.resume_config c USING(user_id, resume_id)
ON CONFLICT (user_id, operation_id) DO NOTHING;

-- 两个入口都先验证简历归属。私有函数只读取该用户的待确认操作。
CREATE FUNCTION private.inspect_share_creation(
  actor uuid, p_resume_id uuid, p_job_id uuid, p_target_kind text, p_version_id bigint
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  operation private.share_creation_checkpoints%ROWTYPE;
  result jsonb;
BEGIN
  SELECT * INTO operation FROM private.share_creation_checkpoints
  WHERE user_id = actor AND resume_id = p_resume_id AND acknowledged_at IS NULL
    AND CASE p_target_kind
      WHEN 'current' THEN target_kind = 'current'
      WHEN 'freeze' THEN target_kind = 'freeze' AND job_id IS NOT DISTINCT FROM p_job_id
      WHEN 'history' THEN target_kind <> 'current' AND version_id = p_version_id
      ELSE false END;

  IF NOT FOUND THEN RETURN jsonb_build_object('phase', 'none'); END IF;

  result := jsonb_build_object('operationId', operation.operation_id);
  IF operation.share_id IS NOT NULL THEN
    SELECT result || jsonb_build_object(
      'phase', 'published', 'settingsRevision', settings_revision, 'shareId', id, 'label', label,
      'createdAt', created_at, 'active', is_active, 'archivedAt', archived_at,
      'expiresAt', expires_at, 'passwordPending', password_pending
    ) INTO result FROM public.resume_shares
    WHERE id = operation.share_id AND resume_id = p_resume_id AND user_id = actor;
    IF FOUND THEN RETURN result; END IF;
  ELSE
    SELECT result || jsonb_build_object(
      'phase', 'frozen', 'displayName', operation.display_name, 'versionId', v.id, 'versionNo', v.version_no,
      'versionLabel', coalesce(nullif(btrim(v.version_name), ''), nullif(btrim(v.milestone_name), ''), '未命名版本'),
      'versionCreatedAt', v.created_at
    ) INTO result
    FROM public.resume_config_versions v
    WHERE v.id = operation.version_id AND v.resume_id = p_resume_id AND v.user_id = actor
      AND v.status = 'frozen' AND v.document_revision = operation.frozen_revision
      AND v.company_id IS NOT DISTINCT FROM operation.job_id
      AND (operation.job_id IS NULL OR EXISTS (
        SELECT 1 FROM public.company WHERE id = operation.job_id AND user_id = actor AND resume_id = p_resume_id
      ));
    IF FOUND AND operation.job_id IS DISTINCT FROM p_job_id THEN
      RETURN jsonb_build_object('phase', 'other-job');
    END IF;
    IF FOUND THEN RETURN result; END IF;
  END IF;
  RETURN jsonb_build_object('operationId', operation.operation_id, 'phase', 'removed');
END;
$$;
REVOKE ALL ON FUNCTION private.inspect_share_creation FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.inspect_share_creation(
  p_owner_id uuid, p_resume_id uuid, p_job_id uuid, p_target_kind text, p_version_id bigint
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR p_owner_id IS DISTINCT FROM actor OR NOT EXISTS (
    SELECT 1 FROM public.resume_config WHERE resume_id = p_resume_id AND user_id = actor
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'resume not accessible';
  END IF;

  RETURN private.inspect_share_creation(actor,p_resume_id,p_job_id,p_target_kind,p_version_id);
END;
$$;

-- 首次建链和后续发布共用一次文档校验与发布批次写入。调用方固定 owner，锁序为简历、版本、链接。
CREATE FUNCTION private.publish_share_revision(
  p_owner_id uuid, p_expected_revision bigint, p_share_id uuid, p_version_id bigint,
  p_snapshot jsonb, p_template_manifest jsonb, p_display_name text, p_source_kind text,
  p_source_version_id bigint, p_source_version_no integer, p_source_version_label text,
  p_source_version_created_at timestamptz, p_anchor_document jsonb, p_document_hash text,
  p_projection_reference_date date, p_expected_document_revision bigint
) RETURNS TABLE(release_id uuid, release_no integer, scope_id uuid)
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_share public.resume_shares%ROWTYPE;
  v_version public.resume_config_versions%ROWTYPE;
  v_release_id uuid;
  v_release_no integer;
  v_scope_id uuid;
  v_current_version_id bigint;
  v_resume_id uuid;
BEGIN
  SELECT c.resume_id, c.current_version_id INTO v_resume_id, v_current_version_id
  FROM public.resume_config c JOIN public.resume_shares s USING (resume_id,user_id)
  WHERE s.id = p_share_id AND c.user_id = p_owner_id FOR UPDATE OF c;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='PS409', MESSAGE='share_settings_conflict';
  END IF;
  IF p_source_kind = 'current' AND p_version_id IS DISTINCT FROM v_current_version_id THEN
    RAISE EXCEPTION USING ERRCODE='P0409', MESSAGE='stale_document';
  END IF;
  SELECT * INTO v_version FROM public.resume_config_versions
  WHERE id = p_version_id AND resume_id = v_resume_id AND user_id = p_owner_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='P0002', MESSAGE='resume version not found';
  END IF;
  IF p_source_kind = 'current' AND v_version.status <> 'active' THEN
    RAISE EXCEPTION USING ERRCODE='P0409', MESSAGE='stale_document';
  END IF;
  IF p_source_kind = 'history' AND v_version.status <> 'frozen' THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='history source must be frozen';
  END IF;

  SELECT * INTO v_share FROM public.resume_shares
  WHERE id = p_share_id AND user_id = p_owner_id AND resume_id = v_resume_id
    AND archived_at IS NULL AND settings_revision = p_expected_revision FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='PS409', MESSAGE='share_settings_conflict';
  END IF;

  IF p_snapshot IS NULL
    OR jsonb_typeof(p_snapshot) <> 'object'
    OR p_template_manifest IS NULL
    OR jsonb_typeof(p_template_manifest) <> 'object'
    OR NOT public.is_valid_resume_comment_anchor_document(p_anchor_document, p_document_hash)
    OR p_expected_document_revision IS NULL
    OR p_expected_document_revision <= 0
    OR p_expected_document_revision IS DISTINCT FROM v_version.document_revision
    OR p_projection_reference_date IS DISTINCT FROM v_version.projection_reference_date THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid version release document';
  END IF;
  IF p_source_kind IS NULL OR p_source_kind NOT IN ('current', 'history') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid source kind';
  END IF;
  IF p_source_kind = 'current' AND (
    p_source_version_id IS NOT NULL
    OR p_source_version_no IS NOT NULL
    OR p_source_version_label IS NOT NULL
    OR p_source_version_created_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'current source cannot include history metadata';
  END IF;
  IF p_source_kind = 'history' AND (
    p_source_version_id IS NULL
    OR p_source_version_id <> p_version_id
    OR p_source_version_no IS NULL
    OR p_source_version_label IS NULL
    OR p_source_version_created_at IS NULL
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'history source metadata is incomplete';
  END IF;

  SELECT coalesce(max(releases.release_no), 0) + 1 INTO v_release_no
  FROM public.resume_share_releases AS releases
  WHERE releases.share_id = p_share_id;

  INSERT INTO public.resume_share_releases (
    share_id, release_no, snapshot, template_manifest, display_name,
    source_kind, source_version_id, source_version_no, source_version_label,
    source_version_created_at, created_by
  ) VALUES (
    p_share_id, v_release_no, p_snapshot, p_template_manifest, p_display_name,
    p_source_kind, p_source_version_id, p_source_version_no, p_source_version_label,
    p_source_version_created_at, p_owner_id
  ) RETURNING id INTO v_release_id;

  INSERT INTO public.resume_comment_scopes (
    kind, owner_user_id, resume_id, version_id, anchor_document,
    document_hash, document_revision, projection_reference_date
  ) VALUES (
    'version', p_owner_id, v_share.resume_id, v_version.id, p_anchor_document,
    p_document_hash, v_version.document_revision, p_projection_reference_date
  ) ON CONFLICT DO NOTHING;
  SELECT id INTO v_scope_id
  FROM public.resume_comment_scopes
  WHERE kind = 'version'
    AND version_id = v_version.id AND owner_user_id = p_owner_id
    AND archived_at IS NULL;

  UPDATE public.resume_shares
  SET version_id = v_version.id,
      current_release_id = v_release_id,
      snapshot = p_snapshot,
      template_manifest = p_template_manifest,
      display_name = p_display_name,
      source_kind = p_source_kind,
      source_version_id = p_source_version_id,
      source_version_no = p_source_version_no,
      source_version_label = p_source_version_label,
      source_version_created_at = p_source_version_created_at,
      updated_at = now()
  WHERE id = p_share_id;

  RETURN QUERY SELECT v_release_id, v_release_no, v_scope_id;
END;
$$;
REVOKE ALL ON FUNCTION private.publish_share_revision FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.publish_share_revision(
  p_expected_revision bigint, p_share_id uuid, p_version_id bigint, p_snapshot jsonb,
  p_template_manifest jsonb, p_display_name text, p_source_kind text,
  p_source_version_id bigint, p_source_version_no integer, p_source_version_label text,
  p_source_version_created_at timestamptz, p_anchor_document jsonb, p_document_hash text,
  p_projection_reference_date date, p_expected_document_revision bigint
) RETURNS TABLE(release_id uuid, release_no integer, scope_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
  SELECT * FROM private.publish_share_revision(
    auth.uid(),p_expected_revision,p_share_id,p_version_id,p_snapshot,p_template_manifest,
    p_display_name,p_source_kind,p_source_version_id,p_source_version_no,p_source_version_label,
    p_source_version_created_at,p_anchor_document,p_document_hash,p_projection_reference_date,
    p_expected_document_revision
  )
$$;

-- 只有已验明用户身份并完成口令哈希的 Edge 可以调用。冻结、发布、设密在同一事务完成。
CREATE FUNCTION public.create_share_once(p_owner_id uuid, p_command jsonb, p_password_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s'
AS $$
DECLARE
  resume uuid := (p_command->>'p_resume_id')::uuid;
  job uuid := (p_command->>'p_job_id')::uuid;
  operation uuid := (p_command->>'p_operation_id')::uuid;
  source text := p_command->>'p_source_kind';
  version bigint := (p_command->>'p_version_id')::bigint;
  projection date := (p_command->>'p_projection_reference_date')::date;
  details jsonb := p_command->'p_freeze';
  previous uuid := (details->>'replaceOperationId')::uuid;
  recover boolean := coalesce((p_command->>'p_from_freeze')::boolean,false);
  pending jsonb;
  frozen public.resume_config_versions%ROWTYPE;
  publication public.resume_shares%ROWTYPE;
  link uuid;
  result jsonb;
BEGIN
  IF operation IS NULL OR source IS NULL OR source NOT IN ('freeze','history','current')
      OR (recover AND source <> 'history') OR (previous = operation)
      OR projection IS NULL OR NOT isfinite(projection)
      OR btrim(p_password_hash) = '' OR char_length(p_command->>'p_label') > 120 THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='invalid share command';
  END IF;
  IF p_owner_id IS NULL OR (auth.uid() IS NOT NULL AND auth.uid() <> p_owner_id) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='invalid share owner';
  END IF;
  PERFORM 1 FROM public.resume_config WHERE resume_id=resume AND user_id=p_owner_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='resume not accessible';
  END IF;
  pending := private.inspect_share_creation(p_owner_id,resume,job,source,version);
  IF pending->>'phase' <> 'none' AND NOT (
    pending->>'phase' = 'frozen' AND (
      (recover AND pending->>'operationId' = operation::text) OR
      (source = 'freeze' AND previous IS NOT NULL AND pending->>'operationId' = previous::text)
    )
  ) THEN
    RETURN jsonb_build_object('checkpoint',pending);
  END IF;

  IF job IS NOT NULL THEN
    PERFORM 1 FROM public.company
      WHERE id=job AND user_id=p_owner_id AND resume_id=resume FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='job does not match resume';
    END IF;
  END IF;

  IF source = 'freeze' THEN
    IF jsonb_typeof(details->'snapshot') IS DISTINCT FROM 'object'
       OR nullif(btrim(details->>'versionName'),'') IS NULL THEN
      RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='invalid freeze command';
    END IF;
    IF previous IS NOT NULL THEN
      -- 用户明确放弃原稿时，迟到的旧请求也不能再创建链接。
      INSERT INTO private.share_creation_checkpoints AS old
        (user_id, operation_id, resume_id, job_id, target_kind, acknowledged_at)
      VALUES (p_owner_id,previous,resume,job,'freeze',now())
      ON CONFLICT (user_id,operation_id) DO UPDATE SET acknowledged_at=now(), display_name=NULL
      WHERE old.resume_id=resume AND old.job_id IS NOT DISTINCT FROM job AND old.target_kind='freeze'
        AND old.share_id IS NULL AND old.acknowledged_at IS NULL;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE='PS409', MESSAGE='previous operation changed';
      END IF;
    END IF;
    INSERT INTO public.resume_config_versions
      (user_id,resume_id,version_name,company_id,snapshot,status,projection_reference_date)
    VALUES (p_owner_id,resume,details->>'versionName',job,details->'snapshot','frozen',projection)
    RETURNING * INTO frozen;
    version := frozen.id;
  ELSE
    PERFORM 1 FROM public.resume_config_versions
      WHERE id=version AND resume_id=resume AND user_id=p_owner_id FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='resume version not accessible';
    END IF;
  END IF;

  -- 链接、密码和首个发布批次在同一事务提交，只有旧未完成操作还需单独激活。
  INSERT INTO public.resume_shares (
    resume_id,user_id,token,label,display_name,snapshot,template_manifest,expires_at,purpose,
    show_phone,show_email,allow_comments,version_id,source_kind,source_version_id,
    source_version_no,source_version_label,source_version_created_at,is_active,password_hash
  ) VALUES (
    resume,p_owner_id,p_command->>'p_token',p_command->>'p_label',p_command->>'p_display_name',
    p_command->'p_snapshot',p_command->'p_template_manifest',(p_command->>'p_expires_at')::timestamptz,
    p_command->>'p_purpose',(p_command->>'p_show_phone')::boolean,(p_command->>'p_show_email')::boolean,
    (p_command->>'p_allow_comments')::boolean,version,CASE WHEN source='freeze' THEN 'history' ELSE source END,
    coalesce(frozen.id,(p_command->>'p_source_version_id')::bigint),
    coalesce(frozen.version_no,(p_command->>'p_source_version_no')::integer),
    coalesce(frozen.version_name,p_command->>'p_source_version_label'),
    coalesce(frozen.created_at,(p_command->>'p_source_version_created_at')::timestamptz),true,p_password_hash
  ) RETURNING * INTO publication;
  link := publication.id;

  IF recover THEN
    UPDATE private.share_creation_checkpoints AS c SET share_id=link, display_name=NULL
    WHERE c.user_id=p_owner_id AND c.operation_id=operation AND c.target_kind='freeze'
      AND c.resume_id=resume AND c.job_id IS NOT DISTINCT FROM job AND c.version_id=version
      AND c.share_id IS NULL AND c.acknowledged_at IS NULL
      AND c.frozen_revision=(p_command->>'p_expected_document_revision')::bigint;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE='PS409', MESSAGE='freeze operation changed';
    END IF;
  ELSE
    INSERT INTO private.share_creation_checkpoints
      (user_id,operation_id,resume_id,job_id,version_id,target_kind,frozen_revision,share_id)
    VALUES (p_owner_id,operation,resume,job,version,source,frozen.document_revision,link);
  END IF;

  PERFORM private.publish_share_revision(
    p_owner_id,publication.settings_revision,link,version,publication.snapshot,publication.template_manifest,
    publication.display_name,publication.source_kind,publication.source_version_id,publication.source_version_no,
    publication.source_version_label,publication.source_version_created_at,
    p_command->'p_anchor_document',p_command->>'p_document_hash',projection,
    coalesce(frozen.document_revision,(p_command->>'p_expected_document_revision')::bigint)
  );
  select jsonb_build_object(
    'id', s.id, 'resume_id', s.resume_id, 'user_id', s.user_id, 'token', s.token,
    'settings_revision', s.settings_revision, 'label', s.label, 'is_active', s.is_active, 'has_password', s.has_password,
    'expires_at', s.expires_at, 'view_count', s.view_count, 'last_viewed_at', s.last_viewed_at,
    'created_at', s.created_at, 'updated_at', s.updated_at, 'current_release_id', s.current_release_id,
    'allow_comments', s.allow_comments, 'purpose', s.purpose, 'show_phone', s.show_phone,
    'show_email', s.show_email, 'archived_at', s.archived_at, 'version_id', s.version_id,
    'version', jsonb_build_object('id', v.id, 'document_revision', v.document_revision),
    'current_release', jsonb_build_object('id', r.id, 'release_no', r.release_no,
      'display_name', r.display_name, 'source_kind', r.source_kind, 'source_version_id', r.source_version_id,
      'source_version_no', r.source_version_no, 'source_version_label', r.source_version_label,
      'source_version_created_at', r.source_version_created_at, 'created_at', r.created_at)
  ) INTO STRICT result
  FROM public.resume_shares s
  JOIN public.resume_config_versions v ON v.id = s.version_id
  JOIN public.resume_share_releases r ON r.id = s.current_release_id
  WHERE s.id=link AND s.user_id=p_owner_id;
  RETURN jsonb_build_object('record',result);
END;
$$;
REVOKE ALL ON FUNCTION public.create_share_once(uuid,jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_share_once(uuid,jsonb,text) TO service_role;

commit;
