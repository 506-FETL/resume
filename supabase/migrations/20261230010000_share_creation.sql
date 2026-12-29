begin;
-- release: maintenance

-- 旧页面和旧 Edge 退出后再升级。未收到确认的成品链接直接迁移，仍在等用户选择的原稿或密码需要先处理。
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM private.share_creation_checkpoints c
    LEFT JOIN public.resume_shares s ON s.id = c.share_id AND s.user_id = c.user_id
    LEFT JOIN public.resume_config_versions v ON v.id = c.version_id AND v.user_id = c.user_id
    WHERE c.acknowledged_at IS NULL
      AND (s.password_pending OR (c.share_id IS NULL AND v.status = 'frozen'))
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '55006', MESSAGE = 'unfinished_share_creation';
  END IF;
END;
$$;

-- 历史版本关联岗位的触发器已经显式使用 public.company。
ALTER FUNCTION public.validate_resume_version_job_owner() SET search_path = '';

ALTER TABLE public.resume_shares ADD COLUMN creation_operation_id uuid;
UPDATE public.resume_shares s SET creation_operation_id = c.operation_id
FROM private.share_creation_checkpoints c
WHERE s.id = c.share_id AND s.user_id = c.user_id;
CREATE UNIQUE INDEX resume_shares_creation_operation
  ON public.resume_shares (user_id, creation_operation_id)
  WHERE creation_operation_id IS NOT NULL;

DROP FUNCTION public.acknowledge_share_creation(uuid,text),
              public.acknowledge_share_creation(uuid,text,bigint);
DROP FUNCTION public.inspect_share_creation, private.inspect_share_creation;
DROP FUNCTION public.create_resume_share_release_tracked, public.freeze_share_version_tracked;
DROP FUNCTION public.create_resume_share_release, public.publish_resume_share_release, public.freeze_share_version;
DROP FUNCTION public.change_share_state(uuid,bigint,text,uuid,boolean),
              public.save_share_settings(uuid,uuid,bigint,jsonb,uuid);
DROP FUNCTION private.lock_pending_share;
DROP TABLE private.share_creation_checkpoints, private.share_freeze_receipts;

-- 设置与归档直接返回本次写入的公开字段。口令仅保留在库内。
CREATE FUNCTION public.save_share_settings(
  p_owner_id uuid, p_share_id uuid, p_expected_revision bigint, p_patch jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  result jsonb;
BEGIN
  IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR p_patch = '{}'::jsonb
     OR p_patch - ARRAY['label','expires_at','show_phone','show_email','allow_comments','password_hash'] <> '{}'::jsonb THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_share_settings';
  END IF;

  UPDATE public.resume_shares AS s SET
    label = CASE WHEN p_patch ? 'label' THEN p_patch->>'label' ELSE s.label END,
    expires_at = CASE WHEN p_patch ? 'expires_at' THEN (p_patch->>'expires_at')::timestamptz ELSE s.expires_at END,
    show_phone = coalesce((p_patch->>'show_phone')::boolean, s.show_phone),
    show_email = coalesce((p_patch->>'show_email')::boolean, s.show_email),
    allow_comments = coalesce((p_patch->>'allow_comments')::boolean, s.allow_comments),
    password_hash = CASE WHEN p_patch ? 'password_hash' THEN p_patch->>'password_hash' ELSE s.password_hash END
  WHERE s.id = p_share_id AND s.user_id = p_owner_id AND s.archived_at IS NULL
    AND s.settings_revision = p_expected_revision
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

CREATE FUNCTION public.change_share_state(
  p_share_id uuid, p_expected_revision bigint, p_action text,
  p_require_password boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  actor uuid := auth.uid();
  link public.resume_shares%ROWTYPE;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'authentication required';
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
  ELSIF p_action = 'delete' THEN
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

REVOKE ALL ON FUNCTION public.save_share_settings(uuid,uuid,bigint,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_share_settings(uuid,uuid,bigint,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.change_share_state(uuid,bigint,text,boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.change_share_state(uuid,bigint,text,boolean) TO authenticated;

-- 只有已验明用户身份并完成口令哈希的 Edge 可以调用。冻结、发布、设密在同一事务完成。
CREATE OR REPLACE FUNCTION public.create_share_once(p_owner_id uuid, p_command jsonb, p_password_hash text)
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
  frozen public.resume_config_versions%ROWTYPE;
  publication public.resume_shares%ROWTYPE;
  link uuid;
  result jsonb;
BEGIN
  IF operation IS NULL OR source IS NULL OR source NOT IN ('freeze','history','current')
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
  -- 同一操作只返回首次生成的链接。重试不再冻结、改密码或发布新的批次。
  SELECT id INTO link FROM public.resume_shares
  WHERE user_id = p_owner_id AND creation_operation_id = operation AND resume_id = resume;
  IF NOT FOUND THEN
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

    INSERT INTO public.resume_shares (
      creation_operation_id,resume_id,user_id,token,label,display_name,snapshot,template_manifest,expires_at,purpose,
      show_phone,show_email,allow_comments,version_id,source_kind,source_version_id,
      source_version_no,source_version_label,source_version_created_at,is_active,password_hash
    ) VALUES (
      operation,resume,p_owner_id,p_command->>'p_token',p_command->>'p_label',p_command->>'p_display_name',
      p_command->'p_snapshot',p_command->'p_template_manifest',(p_command->>'p_expires_at')::timestamptz,
      p_command->>'p_purpose',(p_command->>'p_show_phone')::boolean,(p_command->>'p_show_email')::boolean,
      (p_command->>'p_allow_comments')::boolean,version,CASE WHEN source='freeze' THEN 'history' ELSE source END,
      coalesce(frozen.id,(p_command->>'p_source_version_id')::bigint),
      coalesce(frozen.version_no,(p_command->>'p_source_version_no')::integer),
      coalesce(frozen.version_name,p_command->>'p_source_version_label'),
      coalesce(frozen.created_at,(p_command->>'p_source_version_created_at')::timestamptz),true,p_password_hash
    ) RETURNING * INTO publication;
    link := publication.id;

    PERFORM private.publish_share_revision(
      p_owner_id,publication.settings_revision,link,version,publication.snapshot,publication.template_manifest,
      publication.display_name,publication.source_kind,publication.source_version_id,publication.source_version_no,
      publication.source_version_label,publication.source_version_created_at,
      p_command->'p_anchor_document',p_command->>'p_document_hash',projection,
      coalesce(frozen.document_revision,(p_command->>'p_expected_document_revision')::bigint)
    );
  END IF;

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
  RETURN jsonb_build_object('record',result,'replayed',publication.id IS NULL);
END;
$$;
REVOKE ALL ON FUNCTION public.create_share_once(uuid,jsonb,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_share_once(uuid,jsonb,text) TO service_role;

commit;
