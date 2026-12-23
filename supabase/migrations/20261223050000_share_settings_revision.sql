BEGIN;

-- 访问计数与随编辑更新的当前版本不会使正在编辑的设置失效。
ALTER TABLE public.resume_shares
  ADD COLUMN settings_revision bigint NOT NULL DEFAULT 0;
GRANT SELECT (settings_revision) ON public.resume_shares TO authenticated;

CREATE FUNCTION private.track_share_settings_revision()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.settings_revision := OLD.settings_revision;
  IF ROW(NEW.label, NEW.expires_at, NEW.allow_comments, NEW.show_phone, NEW.show_email,
         NEW.password_hash, NEW.password_pending, NEW.is_active, NEW.archived_at)
     IS DISTINCT FROM
     ROW(OLD.label, OLD.expires_at, OLD.allow_comments, OLD.show_phone, OLD.show_email,
         OLD.password_hash, OLD.password_pending, OLD.is_active, OLD.archived_at)
     OR (OLD.current_release_id IS NOT NULL AND NEW.current_release_id IS DISTINCT FROM OLD.current_release_id) THEN
    NEW.settings_revision := OLD.settings_revision + 1;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.track_share_settings_revision() FROM PUBLIC, anon, authenticated;
-- 排在 require_share_password 之后。首次写入发布指针仍为初始修订。
CREATE TRIGGER track_share_settings_revision BEFORE UPDATE ON public.resume_shares
  FOR EACH ROW EXECUTE FUNCTION private.track_share_settings_revision();

-- 首次设密、取消和回执确认均按操作、链接的顺序锁定。
CREATE FUNCTION private.lock_pending_share(
  p_owner_id uuid, p_share_id uuid, p_operation_id uuid
) RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  PERFORM 1 FROM private.share_creation_checkpoints
  WHERE user_id = p_owner_id AND share_id = p_share_id AND operation_id = p_operation_id
    AND acknowledged_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'share_settings_conflict';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.lock_pending_share(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Edge 已鉴权、限流并完成口令处理。普通编辑只提交实际变更；首次激活不重写其他设置。
CREATE FUNCTION public.save_share_settings(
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
    'allow_comments', s.allow_comments, 'settings_revision', s.settings_revision
  ) INTO result;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'share_settings_conflict';
  END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.save_share_settings(uuid, uuid, bigint, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_share_settings(uuid, uuid, bigint, jsonb, uuid) TO service_role;

-- 浏览器仅通过有条件的动作改变链接。不向调用方返回整行（包含口令哈希）。
CREATE FUNCTION public.change_share_state(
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
  ELSIF p_action IN ('delete','cancel_pending') THEN
    IF p_action = 'cancel_pending' AND
       (link.settings_revision <> 0 OR NOT link.password_pending OR link.is_active) THEN
      RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'share_settings_conflict';
    END IF;
    PERFORM public.delete_resume_share_permanently(p_share_id, actor);
  ELSIF p_action IN ('enable','disable') THEN
    IF p_action = 'enable' AND p_require_password AND NOT link.has_password THEN
      RAISE EXCEPTION USING ERRCODE = 'PS401', MESSAGE = 'password_required';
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
REVOKE ALL ON FUNCTION public.change_share_state(uuid, bigint, text, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_share_state(uuid, bigint, text, uuid, boolean) TO authenticated;
REVOKE UPDATE, DELETE ON public.resume_shares FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.archive_resume_share(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.delete_resume_share_permanently(uuid, uuid) FROM PUBLIC, anon, authenticated;

REVOKE INSERT ON public.resume_shares FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_resume_share_release(
  uuid, text, bigint, jsonb, jsonb, text, text, bigint, integer, text,
  timestamptz, jsonb, text, date, bigint, text, timestamptz, text,
  boolean, boolean, boolean, boolean
) FROM PUBLIC, anon, authenticated;

-- 复用原发布事务的 config -> version -> share 锁顺序。发布会更换发布批次，
-- 因而恰好递增一次修订。事务结束前核对，不符则回滚发布和评论关联。
CREATE FUNCTION public.publish_share_revision(
  p_expected_revision bigint,
  p_share_id uuid,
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
  p_expected_document_revision bigint
)
RETURNS TABLE (
  release_id uuid,
  release_no integer,
  scope_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
AS $$
BEGIN
  -- 此处只读，不提前锁链接。发布期间的并发更改由末尾锁内修订检查兜底。
  IF NOT EXISTS (
    SELECT 1 FROM public.resume_shares WHERE id = p_share_id AND user_id = auth.uid()
      AND archived_at IS NULL AND settings_revision = p_expected_revision
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'share_settings_conflict';
  END IF;
  RETURN QUERY SELECT * FROM public.publish_resume_share_release(
    p_share_id, p_version_id, p_snapshot, p_template_manifest, p_display_name,
    p_source_kind, p_source_version_id, p_source_version_no, p_source_version_label,
    p_source_version_created_at, p_anchor_document, p_document_hash, p_projection_reference_date,
    p_expected_document_revision
  );
  IF NOT EXISTS (
    SELECT 1 FROM public.resume_shares WHERE id = p_share_id AND user_id = auth.uid()
      AND settings_revision - 1 = p_expected_revision
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'share_settings_conflict';
  END IF;
EXCEPTION WHEN SQLSTATE 'P0002' OR SQLSTATE '55000' THEN
  -- 发布过程也会校验简历和历史版本，保留与链接无关的原始错误。
  IF NOT EXISTS (
    SELECT 1 FROM public.resume_shares WHERE id = p_share_id AND user_id = auth.uid()
      AND archived_at IS NULL AND settings_revision = p_expected_revision
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'share_settings_conflict';
  END IF;
  RAISE;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.publish_resume_share_release(
  uuid, bigint, jsonb, jsonb, text, text, bigint, integer, text, timestamptz, jsonb, text, date, bigint
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.publish_share_revision(
  bigint, uuid, bigint, jsonb, jsonb, text, text, bigint, integer, text, timestamptz, jsonb, text, date, bigint
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.publish_share_revision(
  bigint, uuid, bigint, jsonb, jsonb, text, text, bigint, integer, text, timestamptz, jsonb, text, date, bigint
) TO authenticated;

-- 卡片与恢复提示使用同一行的修订，禁止单独读取新修订拼到旧快照上。
create or replace function public.get_share_management_cards(
  p_keyword text, p_resume_ids uuid[], p_status text, p_page integer
) returns setof jsonb
language sql stable security invoker set search_path = ''
as $$
  with page_keys as materialized (
    select e.id, e.resume_id, count(*) over () as filtered_total,
      count(*) over (partition by e.resume_id) as group_count,
      first_value(e.created_at) over priority as group_time,
      first_value(e.id) over priority as group_head, e.created_at as link_time
    from private.share_management_matches(p_keyword, p_resume_ids) e
    where p_status = 'all' or e.share_status = p_status
    window priority as (partition by e.resume_id order by e.created_at desc, e.id desc)
    order by group_time desc, group_head desc, link_time desc, e.id desc
    limit 20 offset ((greatest(1, p_page)::bigint - 1) * 20)
  )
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
      'source_version_created_at', r.source_version_created_at, 'created_at', r.created_at),
    'group_title', c.display_name, 'group_count', k.group_count, 'filtered_total', k.filtered_total
  )
  from page_keys k
  join public.resume_shares s on s.id = k.id
  left join public.resume_config c on c.resume_id = k.resume_id and c.user_id = s.user_id
  join public.resume_config_versions v on v.id = s.version_id
  join public.resume_share_releases r on r.id = s.current_release_id
  order by k.group_time desc, k.group_head desc, k.link_time desc, k.id desc;
$$;

CREATE OR REPLACE FUNCTION public.inspect_share_creation(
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

CREATE FUNCTION public.acknowledge_share_creation(p_operation_id uuid, p_phase text, p_expected_revision bigint)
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

  IF p_phase = 'published' THEN
    PERFORM 1 FROM public.resume_shares
    WHERE id = operation.share_id AND user_id = actor AND settings_revision = p_expected_revision FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'share_settings_conflict';
    END IF;
  END IF;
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
REVOKE ALL ON FUNCTION public.acknowledge_share_creation(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.acknowledge_share_creation(uuid, text, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.acknowledge_share_creation(uuid, text, bigint) TO authenticated;

COMMIT;
