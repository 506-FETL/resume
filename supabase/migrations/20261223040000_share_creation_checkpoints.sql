-- 只追踪新客户端的操作。旧冻结回执无法区分已发布、已主动放弃和等待处理。
-- 删除原件后仍保留标识以识别已删除的操作，不持久化第二份正文或访问凭据。
ALTER TABLE public.resume_shares ADD CONSTRAINT archived_share_stays_inactive
  CHECK (archived_at IS NULL OR is_active IS NOT TRUE) NOT VALID;

CREATE TABLE private.share_creation_checkpoints (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  operation_id uuid NOT NULL,
  resume_id uuid NOT NULL REFERENCES public.resume_config(resume_id) ON DELETE CASCADE,
  job_id uuid,
  version_id bigint,
  target_kind text NOT NULL CHECK (target_kind IN ('current','freeze','history')),
  frozen_revision bigint,
  display_name text,
  share_id uuid,
  acknowledged_at timestamptz,
  PRIMARY KEY (user_id, operation_id),
  UNIQUE (share_id),
  CHECK (target_kind = 'freeze' OR (version_id IS NOT NULL AND share_id IS NOT NULL)),
  CHECK (target_kind <> 'freeze' OR acknowledged_at IS NOT NULL OR
         (version_id IS NOT NULL AND frozen_revision IS NOT NULL))
);

ALTER TABLE private.share_creation_checkpoints ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.share_creation_checkpoints FROM PUBLIC, anon, authenticated;

-- 最新投递和手选同一历史必须指向同一操作，不允许换入口绕开核实。
CREATE UNIQUE INDEX share_pending_freeze ON private.share_creation_checkpoints
  (user_id, resume_id, job_id) NULLS NOT DISTINCT WHERE target_kind = 'freeze' AND acknowledged_at IS NULL;

-- 随编辑更新的链接会随当前版本一起切换，不能用创建时的版本号定位。
CREATE UNIQUE INDEX share_pending_live ON private.share_creation_checkpoints
  (user_id, resume_id) WHERE target_kind = 'current' AND acknowledged_at IS NULL;

CREATE UNIQUE INDEX share_pending_target ON private.share_creation_checkpoints
  (user_id, resume_id, version_id) WHERE target_kind <> 'current' AND acknowledged_at IS NULL;

-- 使用者的已提交事实。恢复前只读元数据，正文由确认后的历史读取端口取回。
CREATE FUNCTION public.inspect_share_creation(
  p_owner_id uuid, p_resume_id uuid, p_job_id uuid, p_target_kind text, p_version_id bigint
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  operation private.share_creation_checkpoints%ROWTYPE;
  result jsonb;
BEGIN
  IF actor IS NULL OR p_owner_id IS DISTINCT FROM actor OR NOT EXISTS (
    SELECT 1 FROM public.resume_config WHERE resume_id = p_resume_id AND user_id = actor
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'resume not accessible';
  END IF;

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
      'phase', 'published', 'shareId', id, 'label', label,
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

CREATE FUNCTION public.acknowledge_share_creation(p_operation_id uuid, p_phase text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  operation private.share_creation_checkpoints%ROWTYPE;
  result jsonb;
BEGIN
  IF actor IS NULL OR p_phase IS NULL OR p_phase NOT IN ('published','removed') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'invalid acknowledgement';
  END IF;
  SELECT * INTO operation FROM private.share_creation_checkpoints
  WHERE user_id = actor AND operation_id = p_operation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'operation not found';
  END IF;
  IF operation.acknowledged_at IS NOT NULL THEN RETURN; END IF;

  result := public.inspect_share_creation(actor, operation.resume_id, operation.job_id,
    operation.target_kind, operation.version_id);
  IF result->>'phase' IS DISTINCT FROM p_phase OR
     result->>'operationId' IS DISTINCT FROM p_operation_id::text THEN
    RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'operation changed';
  END IF;
  UPDATE private.share_creation_checkpoints SET acknowledged_at = now(), display_name = NULL
  WHERE user_id = actor AND operation_id = p_operation_id;
END;
$$;

CREATE FUNCTION public.freeze_share_version_tracked(
  p_owner_id uuid, p_resume_id uuid, p_operation_id uuid, p_version_name text,
  p_company_id uuid, p_snapshot jsonb, p_projection_reference_date date,
  p_replace_operation_id uuid, p_display_name text
)
RETURNS SETOF public.resume_config_versions
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
ROWS 1
AS $$
DECLARE
  actor uuid := auth.uid();
  previous private.share_creation_checkpoints%ROWTYPE;
  frozen public.resume_config_versions%ROWTYPE;
BEGIN
  IF actor IS NULL OR p_owner_id IS DISTINCT FROM actor OR p_operation_id IS NULL
     OR p_replace_operation_id = p_operation_id THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'invalid freeze identity';
  END IF;
  PERFORM 1 FROM public.resume_config WHERE resume_id = p_resume_id AND user_id = actor FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'resume not accessible';
  END IF;
  SELECT * INTO previous FROM private.share_creation_checkpoints
  WHERE user_id = actor AND operation_id = p_operation_id FOR UPDATE;
  IF FOUND THEN
    IF previous.acknowledged_at IS NOT NULL OR previous.target_kind <> 'freeze'
       OR previous.share_id IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'operation already handled';
    END IF;
  ELSIF p_replace_operation_id IS NOT NULL THEN
    -- 即使原请求没到数据库，也用原号记录放弃，阻止迟到的请求再次冻结。
    INSERT INTO private.share_creation_checkpoints AS old (
      user_id, operation_id, resume_id, job_id, target_kind, acknowledged_at
    ) VALUES (actor, p_replace_operation_id, p_resume_id, p_company_id, 'freeze', now())
    ON CONFLICT (user_id, operation_id) DO UPDATE SET acknowledged_at = now(), display_name = NULL
      WHERE old.resume_id = p_resume_id AND old.job_id IS NOT DISTINCT FROM p_company_id
        AND old.target_kind = 'freeze' AND old.share_id IS NULL AND old.acknowledged_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'previous operation changed';
    END IF;
  END IF;

  SELECT * INTO STRICT frozen FROM public.freeze_share_version(
    p_resume_id, p_operation_id, p_version_name, p_company_id, p_snapshot, p_projection_reference_date
  );

  IF previous.operation_id IS NULL THEN
    INSERT INTO private.share_creation_checkpoints
      (user_id, operation_id, resume_id, job_id, version_id, target_kind, frozen_revision, display_name)
    VALUES (actor, p_operation_id, p_resume_id, p_company_id, frozen.id, 'freeze', frozen.document_revision, p_display_name);
  ELSIF previous.version_id IS DISTINCT FROM frozen.id OR
        previous.frozen_revision IS DISTINCT FROM frozen.document_revision THEN
    RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'frozen version changed';
  END IF;
  RETURN NEXT frozen;
END;
$$;


CREATE FUNCTION public.create_resume_share_release_tracked(
  p_owner_id uuid, p_operation_id uuid, p_job_id uuid, p_from_freeze boolean,
  p_resume_id uuid,
  p_token text,
  p_version_id bigint,
  p_snapshot jsonb,
  p_template_manifest jsonb,
  p_display_name text,
  p_source_kind text,
  p_source_version_id bigint,
  p_source_version_no integer,
  p_source_version_label text,
  p_source_version_created_at timestamptz,
  p_anchor_document jsonb,
  p_document_hash text,
  p_projection_reference_date date,
  p_expected_document_revision bigint,
  p_label text,
  p_expires_at timestamptz,
  p_purpose text,
  p_show_phone boolean,
  p_show_email boolean,
  p_allow_comments boolean,
  p_activate boolean
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
DECLARE
  actor uuid := auth.uid();
  created_id uuid;
BEGIN
  IF actor IS NULL OR p_owner_id IS DISTINCT FROM actor OR p_operation_id IS NULL
     OR p_from_freeze IS NULL OR (p_from_freeze AND p_source_kind IS DISTINCT FROM 'history') THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'account changed';
  END IF;
  -- 原创建函数按 auth.uid() 锁定并核对简历和版本，发布与绑定共用这一个事务。
  created_id := public.create_resume_share_release(
    p_resume_id, p_token, p_version_id, p_snapshot,
    p_template_manifest, p_display_name, p_source_kind, p_source_version_id,
    p_source_version_no, p_source_version_label, p_source_version_created_at, p_anchor_document,
    p_document_hash, p_projection_reference_date, p_expected_document_revision, p_label,
    p_expires_at, p_purpose, p_show_phone, p_show_email,
    p_allow_comments, p_activate
  );
  -- 唯一约束或冻结状态冲突会一并回滚刚写入的链接和发布记录。
  IF p_job_id IS NOT NULL THEN
    PERFORM 1 FROM public.company
    WHERE id = p_job_id AND user_id = actor AND resume_id = p_resume_id FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'job does not match resume';
    END IF;
  END IF;
  IF p_from_freeze THEN
    UPDATE private.share_creation_checkpoints c SET share_id = created_id, display_name = NULL
    WHERE c.user_id = actor AND c.operation_id = p_operation_id AND c.target_kind = 'freeze'
      AND c.resume_id = p_resume_id AND c.job_id IS NOT DISTINCT FROM p_job_id
      AND c.version_id = p_version_id AND c.share_id IS NULL AND c.acknowledged_at IS NULL
      AND EXISTS (
        SELECT 1 FROM public.resume_config_versions v
        WHERE v.id = c.version_id AND v.user_id = actor AND v.resume_id = c.resume_id
          AND v.status = 'frozen' AND v.document_revision = c.frozen_revision
          AND v.company_id IS NOT DISTINCT FROM c.job_id
      );
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'freeze operation changed';
    END IF;
  ELSE
    INSERT INTO private.share_creation_checkpoints
      (user_id, operation_id, resume_id, job_id, version_id, target_kind, share_id)
    VALUES (actor, p_operation_id, p_resume_id, p_job_id, p_version_id, p_source_kind, created_id);
  END IF;
  RETURN created_id;
END;
$$;

REVOKE ALL ON FUNCTION public.inspect_share_creation(uuid, uuid, uuid, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.inspect_share_creation(uuid, uuid, uuid, text, bigint) TO authenticated;
REVOKE ALL ON FUNCTION public.acknowledge_share_creation(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.acknowledge_share_creation(uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.freeze_share_version_tracked(uuid, uuid, uuid, text, uuid, jsonb, date, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.freeze_share_version_tracked(uuid, uuid, uuid, text, uuid, jsonb, date, uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.create_resume_share_release_tracked(uuid, uuid, uuid, boolean, uuid, text, bigint, jsonb, jsonb, text, text, bigint, integer, text, timestamptz, jsonb, text, date, bigint, text, timestamptz, text, boolean, boolean, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_resume_share_release_tracked(uuid, uuid, uuid, boolean, uuid, text, bigint, jsonb, jsonb, text, text, bigint, integer, text, timestamptz, jsonb, text, date, bigint, text, timestamptz, text, boolean, boolean, boolean, boolean) TO authenticated;
