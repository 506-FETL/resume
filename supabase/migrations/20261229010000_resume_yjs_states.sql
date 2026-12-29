BEGIN;

-- 持久化富文本协作 Yjs 状态与每字段 HTML 哈希，供房主开会话/重连直接加载，消除定时种子化竞态。
CREATE TABLE public.resume_yjs_states (
  resume_id uuid NOT NULL,
  user_id uuid NOT NULL,
  state bytea NOT NULL,
  field_hashes jsonb NOT NULL DEFAULT '{}'::jsonb,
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

REVOKE ALL ON TABLE public.resume_yjs_states FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.resume_yjs_states TO authenticated;

CREATE POLICY resume_yjs_states_select_own
  ON public.resume_yjs_states
  FOR SELECT TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND private.current_user_owns_resume(resume_id)
  );

CREATE POLICY resume_yjs_states_insert_own
  ON public.resume_yjs_states
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND private.current_user_owns_resume(resume_id)
  );

CREATE POLICY resume_yjs_states_update_own
  ON public.resume_yjs_states
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND private.current_user_owns_resume(resume_id)
  );

CREATE POLICY resume_yjs_states_delete_own
  ON public.resume_yjs_states
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

CREATE FUNCTION public.get_resume_yjs_state(
  p_resume_id uuid
)
RETURNS TABLE (
  state text,
  field_hashes jsonb,
  updated_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT encode(s.state, 'base64'), s.field_hashes, s.updated_at
  FROM public.resume_yjs_states AS s
  WHERE s.resume_id = p_resume_id
    AND s.user_id = (SELECT auth.uid());
$$;

CREATE FUNCTION public.save_resume_yjs_state(
  p_resume_id uuid,
  p_state_base64 text,
  p_field_hashes jsonb DEFAULT '{}'::jsonb
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  owner_id uuid := auth.uid();
  state_bytes bytea;
  saved_at timestamptz;
BEGIN
  IF owner_id IS NULL THEN
    RAISE EXCEPTION '登录状态已失效，请重新登录' USING ERRCODE = '42501';
  END IF;

  IF p_state_base64 IS NULL
     OR length(p_state_base64) = 0
     OR jsonb_typeof(p_field_hashes) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION '协作状态参数无效' USING ERRCODE = '22023';
  END IF;

  state_bytes := decode(p_state_base64, 'base64');

  IF octet_length(state_bytes) = 0
     OR octet_length(state_bytes) > 2097152 THEN
    RAISE EXCEPTION '协作状态大小超出限制' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM public.resume_config
  WHERE resume_id = p_resume_id AND user_id = owner_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '找不到可保存的简历' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.resume_yjs_states AS s (
    resume_id, user_id, state, field_hashes
  ) VALUES (
    p_resume_id, owner_id, state_bytes, p_field_hashes
  )
  ON CONFLICT (resume_id) DO UPDATE SET
    state = EXCLUDED.state,
    field_hashes = EXCLUDED.field_hashes
  WHERE s.user_id = owner_id
  RETURNING updated_at INTO saved_at;

  IF saved_at IS NULL THEN
    RAISE EXCEPTION '找不到可保存的简历' USING ERRCODE = '42501';
  END IF;

  RETURN saved_at;
END;
$$;

REVOKE ALL ON FUNCTION
  public.get_resume_yjs_state(uuid),
  public.save_resume_yjs_state(uuid, text, jsonb)
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.get_resume_yjs_state(uuid),
  public.save_resume_yjs_state(uuid, text, jsonb)
  TO authenticated;

-- 历史版本恢复在同一事务内清除旧 Yjs 状态，下次协作会话按恢复后的正文重新建立。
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

  DELETE FROM public.resume_yjs_states
  WHERE resume_id = p_resume_id AND user_id = p_owner;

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
