BEGIN;
-- release: maintenance

-- 公开频道的旧连接无法靠数据库策略强制退出。维护期间先关闭新开入口，待旧客户端保存并退出。
DO $drain$
BEGIN
  IF EXISTS (
    SELECT FROM public.resume_comment_collaboration_sessions
    WHERE revoked_at IS NULL AND expires_at > clock_timestamp()
  ) THEN
    RAISE EXCEPTION 'active_collaboration_sessions' USING ERRCODE = '55006';
  END IF;
END;
$drain$;

CREATE FUNCTION private.valid_rich_field_hashes(hashes jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT SET search_path = '' AS $$
  SELECT CASE WHEN jsonb_typeof(hashes) <> 'object' OR octet_length(hashes::text) > 262144 THEN false
    ELSE NOT EXISTS (
      SELECT 1 FROM jsonb_each(hashes) h
      WHERE length(h.key) NOT BETWEEN 1 AND 512 OR jsonb_typeof(h.value) <> 'string'
        OR (h.value #>> '{}') !~ '^[a-f0-9]{16}$'
    ) END
$$;

CREATE TABLE public.resume_yjs_states (
  resume_id uuid NOT NULL,
  user_id uuid NOT NULL,
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  state bytea NOT NULL CONSTRAINT resume_yjs_payload_size CHECK (octet_length(state) BETWEEN 1 AND 2097152),
  field_hashes jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT resume_yjs_hashes CHECK (private.valid_rich_field_hashes(field_hashes)),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT resume_yjs_states_pkey PRIMARY KEY (resume_id),
  CONSTRAINT resume_yjs_states_resume_id_fkey
    FOREIGN KEY (resume_id) REFERENCES public.resume_config (resume_id) ON DELETE CASCADE,
  CONSTRAINT resume_yjs_states_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users (id) ON DELETE CASCADE
);

CREATE INDEX idx_resume_yjs_states_user
  ON public.resume_yjs_states (user_id);

CREATE TRIGGER update_resume_yjs_states_updated_at
  BEFORE UPDATE ON public.resume_yjs_states
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.resume_yjs_states ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.resume_yjs_states FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.resume_yjs_states TO authenticated;

CREATE POLICY resume_yjs_states_select_own
  ON public.resume_yjs_states
  FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND private.current_user_owns_resume(resume_id)
  );

-- 仅在正文被独立替换时轮换。普通保存更新 updated_at 和 heads，不能作废首个快照。
-- 数据库中的简历主键也参与空基线，删稿后复用外部 UUID 不会接受旧请求。
CREATE TABLE private.resume_yjs_resets (
  resume_id uuid PRIMARY KEY REFERENCES public.resume_config (resume_id) ON DELETE CASCADE,
  revision uuid NOT NULL DEFAULT gen_random_uuid()
);
REVOKE ALL ON TABLE private.resume_yjs_resets FROM PUBLIC,anon,authenticated;

CREATE FUNCTION private.resume_yjs_baseline(p_resume_id uuid) RETURNS text
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce(s.revision::text, 'empty:' || c.id::text || ':' || coalesce(r.revision::text,'0'))
  FROM public.resume_config c
  LEFT JOIN private.resume_yjs_resets r USING (resume_id)
  LEFT JOIN public.resume_yjs_states s ON s.resume_id=c.resume_id AND s.user_id=c.user_id
  WHERE c.resume_id=p_resume_id AND c.user_id=auth.uid()
$$;
REVOKE ALL ON FUNCTION private.resume_yjs_baseline(uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.load_resume_yjs_state(p_resume_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'revision',private.resume_yjs_baseline(p_resume_id),
    'state',replace(encode(s.state,'base64'),chr(10),''),
    'field_hashes',coalesce(s.field_hashes,'{}'::jsonb))
  FROM public.resume_config c LEFT JOIN public.resume_yjs_states s
    ON s.resume_id=c.resume_id AND s.user_id=c.user_id
  WHERE c.resume_id=p_resume_id AND c.user_id=auth.uid()
$$;

CREATE FUNCTION public.save_resume_yjs_state(
  p_resume_id uuid,p_state_base64 text,p_field_hashes jsonb,p_expected_revision text
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  owner_id uuid := auth.uid();
  baseline text;
  bytes bytea;
  next_revision uuid := gen_random_uuid();
BEGIN
  IF owner_id IS NULL THEN RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501'; END IF;
  IF p_state_base64 IS NULL OR length(p_state_base64) NOT BETWEEN 1 AND 2796204
    OR private.valid_rich_field_hashes(p_field_hashes) IS NOT TRUE THEN
    RAISE EXCEPTION 'invalid_yjs_state' USING ERRCODE = '22023';
  END IF;
  bytes := decode(p_state_base64,'base64');
  IF octet_length(bytes) NOT BETWEEN 1 AND 2097152 THEN
    RAISE EXCEPTION 'invalid_yjs_size' USING ERRCODE = '22023';
  END IF;
  PERFORM 1
    FROM public.resume_config WHERE resume_id=p_resume_id AND user_id=owner_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501'; END IF;
  baseline := private.resume_yjs_baseline(p_resume_id);
  IF baseline IS DISTINCT FROM p_expected_revision OR baseline IS NULL THEN
    RAISE EXCEPTION 'yjs_snapshot_changed' USING ERRCODE = '40001';
  END IF;
  INSERT INTO public.resume_yjs_states AS s (resume_id,user_id,state,field_hashes,revision)
    VALUES(p_resume_id,owner_id,bytes,p_field_hashes,next_revision)
    ON CONFLICT (resume_id) DO UPDATE SET state=excluded.state,
      field_hashes=excluded.field_hashes,revision=excluded.revision
    WHERE s.user_id=owner_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501'; END IF;
  RETURN next_revision;
END;
$$;

CREATE FUNCTION private.clear_resume_yjs_state(p_resume_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  -- 其他标签页可能仍持有有效的租约，正文替换成功时在同一事务终止这些旧会话。
  UPDATE public.resume_comment_collaboration_sessions
    SET revoked_at=clock_timestamp(),updated_at=clock_timestamp()
    WHERE resume_id=p_resume_id AND owner_user_id=auth.uid() AND revoked_at IS NULL;
  INSERT INTO private.resume_yjs_resets(resume_id)
    SELECT resume_id FROM public.resume_config WHERE resume_id=p_resume_id AND user_id=auth.uid()
    ON CONFLICT (resume_id) DO UPDATE SET revision=excluded.revision;
  DELETE FROM public.resume_yjs_states WHERE resume_id=p_resume_id AND user_id=auth.uid()
$$;

-- 独立字段修改（经历打磨等）与旧快照失效同事务，编辑器的日常镜像不走这里。
CREATE FUNCTION public.save_resume_field_changes(
  p_resume_id uuid,p_user_id uuid,p_document jsonb,p_config jsonb,
  p_expected_heads text[],p_expected_updated_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE receipt jsonb;
BEGIN
  receipt := public.save_resume_document(p_resume_id,p_user_id,p_document,p_config,p_expected_heads,p_expected_updated_at);
  PERFORM private.clear_resume_yjs_state(p_resume_id);
  RETURN receipt;
END;
$$;
GRANT USAGE ON SCHEMA private TO authenticated;
REVOKE ALL ON FUNCTION private.clear_resume_yjs_state(uuid),
  public.save_resume_field_changes(uuid,uuid,jsonb,jsonb,text[],timestamptz),
  public.load_resume_yjs_state(uuid),public.save_resume_yjs_state(uuid,text,jsonb,text)
  FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.clear_resume_yjs_state(uuid),
  public.save_resume_field_changes(uuid,uuid,jsonb,jsonb,text[],timestamptz),
  public.load_resume_yjs_state(uuid),public.save_resume_yjs_state(uuid,text,jsonb,text) TO authenticated;

-- 只在真正恢复后的首次提交清理，回执重放不得终止恢复后新开的协作。
CREATE OR REPLACE FUNCTION public.restore_resume_version(
  p_owner uuid, p_resume_id uuid, p_operation uuid, p_target_id bigint,
  p_target_no integer, p_target_revision timestamptz,
  p_expected_revision timestamptz, p_with_backup boolean,
  p_document jsonb, p_expected_heads text[], p_snapshot jsonb,
  p_content_hash text, p_backup_hash text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  current_row public.resume_config%ROWTYPE;
  target public.resume_config_versions%ROWTYPE;
  backup public.resume_config_versions%ROWTYPE;
  restored public.resume_config_versions%ROWTYPE;
  previous private.resume_restore_receipts%ROWTYPE;
  config jsonb;
  restored_snapshot jsonb;
  before_snapshot jsonb;
  saved jsonb;
  reference_day date := (statement_timestamp() AT TIME ZONE 'UTC')::date;
BEGIN
  IF auth.uid() IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'restore_owner_changed' USING ERRCODE = '42501';
  END IF;
  IF p_operation IS NULL OR p_target_id IS NULL OR p_with_backup IS NULL
     OR p_target_revision IS NULL OR NOT isfinite(p_target_revision) OR p_target_no IS NULL
     OR jsonb_typeof(p_snapshot) IS DISTINCT FROM 'object'
     OR NOT (p_snapshot ?& ARRAY[
       'basics','job_intent','application_info','edu_background','work_experience',
       'internship_experience','campus_experience','project_experience','skill_specialty',
       'honors_certificates','self_evaluation','hobbies','order','visibility','type',
       'templateBinding','spacing','font','theme'
     ]) OR (SELECT count(*) FROM jsonb_object_keys(p_snapshot)) <> 19
     OR p_content_hash IS NULL OR p_content_hash !~ '^[0-9a-f]{64}$'
     OR p_with_backup <> (p_backup_hash IS NOT NULL)
     OR (p_backup_hash IS NOT NULL AND p_backup_hash !~ '^[0-9a-f]{64}$')
     OR (p_expected_revision IS NOT NULL AND NOT isfinite(p_expected_revision)) THEN
    RAISE EXCEPTION 'invalid_restore' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO current_row FROM public.resume_config
    WHERE user_id = p_owner AND resume_id = p_resume_id
      AND (parent_resume_id IS NULL OR private.current_user_owns_resume(parent_resume_id))
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'restore_unavailable' USING ERRCODE = '42501'; END IF;

  SELECT * INTO previous FROM private.resume_restore_receipts
    WHERE owner_id = p_owner AND operation_id = p_operation;

  IF FOUND THEN
    IF previous.resume_id <> p_resume_id OR previous.target_id <> p_target_id
       OR previous.target_no <> p_target_no OR previous.target_revision <> p_target_revision
       OR previous.expected_revision IS DISTINCT FROM p_expected_revision
       OR (previous.backup_id IS NOT NULL) <> p_with_backup THEN
      RAISE EXCEPTION 'restore_intent_changed' USING ERRCODE = 'PS409';
    END IF;

    RETURN jsonb_build_object('operation_id', p_operation, 'resume_id', p_resume_id,
      'target_id', p_target_id, 'target_no', p_target_no, 'replayed', true);
  END IF;

  IF current_row.updated_at IS DISTINCT FROM p_expected_revision OR current_row.derived_status = 'generating' THEN
    RAISE EXCEPTION 'restore_revision_changed' USING ERRCODE = 'PS409';
  END IF;

  SELECT * INTO target FROM public.resume_config_versions
    WHERE user_id = p_owner AND resume_id = p_resume_id AND id = p_target_id AND status = 'frozen'
      AND version_no = p_target_no AND updated_at = p_target_revision
    FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'restore_target_unavailable' USING ERRCODE = 'PS409'; END IF;

  IF (SELECT heads FROM public.automerge_documents
      WHERE user_id = p_owner AND resume_id = p_resume_id FOR UPDATE)
     IS DISTINCT FROM p_expected_heads THEN
    RAISE EXCEPTION 'restore_document_changed' USING ERRCODE = 'PS409';
  END IF;

  restored_snapshot := private.verified_restore_snapshot(target.snapshot, p_snapshot);
  config := (restored_snapshot - 'templateBinding') ||
    jsonb_build_object('template_binding', restored_snapshot -> 'templateBinding');
  IF p_with_backup THEN
    SELECT jsonb_object_agg(key, value) INTO before_snapshot
      FROM jsonb_each(to_jsonb(current_row)) WHERE config ? key;
    before_snapshot := (before_snapshot - 'template_binding') ||
      jsonb_build_object('templateBinding', current_row.template_binding);

    INSERT INTO public.resume_config_versions(
      user_id, resume_id, version_name, description, source_type, tags,
      snapshot, content_hash, base_updated_at, status, projection_reference_date
    ) VALUES (
      p_owner, p_resume_id, '恢复前备份', format('恢复到 V%s 前自动保存', target.version_no),
      'autosave', '["恢复前备份"]'::jsonb, before_snapshot, p_backup_hash,
      p_expected_revision, 'frozen', reference_day
    ) RETURNING * INTO backup;
  END IF;

  saved := public.save_resume_document(p_resume_id, p_owner, p_document, config, p_expected_heads, p_expected_revision);

  PERFORM private.clear_resume_yjs_state(p_resume_id);

  INSERT INTO public.resume_config_versions(
    user_id, resume_id, version_name, description, milestone_name, source_type, tags,
    snapshot, content_hash, base_updated_at, status, projection_reference_date
  ) VALUES (
    p_owner, p_resume_id, format('从 V%s 恢复', target.version_no),
    CASE WHEN nullif(btrim(target.version_name), '') IS NOT NULL
      THEN format('从「%s」恢复当前内容', target.version_name)
      ELSE format('从 V%s 恢复当前内容', target.version_no) END,
    nullif(btrim(target.milestone_name), ''), 'restore', coalesce(target.tags, '[]'::jsonb),
    restored_snapshot, p_content_hash, p_expected_revision, 'frozen', reference_day
  ) RETURNING * INTO restored;

  INSERT INTO private.resume_restore_receipts(
    owner_id, operation_id, resume_id, target_id, target_no, target_revision, expected_revision,
    applied_revision, backup_id, restored_id
  ) VALUES (
    p_owner, p_operation, p_resume_id, p_target_id, target.version_no, target.updated_at, p_expected_revision,
    (saved->>'updated_at')::timestamptz, backup.id, restored.id
  );

  RETURN jsonb_build_object('operation_id', p_operation, 'resume_id', p_resume_id,
    'target_id', p_target_id, 'target_no', p_target_no, 'replayed', false, 'current', saved,
    'restored', to_jsonb(restored) - 'snapshot',
    'backup', CASE WHEN p_with_backup THEN to_jsonb(backup) - 'snapshot' END);
END;
$$;
COMMIT;
