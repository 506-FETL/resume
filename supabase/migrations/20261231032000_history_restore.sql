BEGIN;
-- release: maintenance

DROP FUNCTION public.restore_resume_version(uuid,uuid,uuid,bigint,integer,timestamptz,timestamptz,boolean,jsonb,text[],jsonb,text,text);

CREATE FUNCTION public.restore_resume_version(
  p_resume_id uuid, p_operation uuid, p_target_id bigint,
  p_expected_revision timestamptz, p_with_backup boolean,
  p_document jsonb, p_expected_heads text[], p_snapshot jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  owner_id uuid := auth.uid();
  current_row public.resume_config%ROWTYPE;
  target public.resume_config_versions%ROWTYPE;
  backup public.resume_config_versions%ROWTYPE;
  restored public.resume_config_versions%ROWTYPE;
  config jsonb;
  restored_snapshot jsonb;
  before_snapshot jsonb;
  saved jsonb;
  reference_day date := (statement_timestamp() AT TIME ZONE 'UTC')::date;
BEGIN
  IF p_operation IS NULL OR p_with_backup IS NULL
     OR jsonb_typeof(p_snapshot->'basics') IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'invalid_restore' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO current_row FROM public.resume_config
    WHERE user_id = owner_id AND resume_id = p_resume_id
      AND (parent_resume_id IS NULL OR private.current_user_owns_resume(parent_resume_id))
    FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'restore_unavailable' USING ERRCODE = '42501'; END IF;

  IF EXISTS (SELECT FROM public.resume_config_versions
    WHERE user_id=owner_id AND resume_id=p_resume_id AND restore_operation_id=p_operation) THEN
    RETURN jsonb_build_object('operation_id', p_operation, 'resume_id', p_resume_id,
      'replayed', true);
  END IF;

  IF current_row.updated_at IS DISTINCT FROM p_expected_revision THEN
    RAISE EXCEPTION 'restore_revision_changed' USING ERRCODE = 'PS409';
  END IF;

  SELECT * INTO target FROM public.resume_config_versions
    WHERE user_id = owner_id AND resume_id = p_resume_id AND id = p_target_id AND status = 'frozen'
    FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'restore_target_unavailable' USING ERRCODE = 'PS409'; END IF;

  restored_snapshot := jsonb_set(p_snapshot,'{basics,photo}',coalesce(target.snapshot#>'{basics,photo}','null'));
  config := (restored_snapshot - 'templateBinding') ||
    jsonb_build_object('template_binding', restored_snapshot -> 'templateBinding');
  IF p_with_backup THEN
    SELECT jsonb_object_agg(key, value) INTO before_snapshot
      FROM jsonb_each(to_jsonb(current_row)) WHERE key IN (
        'type','basics','job_intent','application_info','edu_background',
        'work_experience','internship_experience','campus_experience','project_experience',
        'skill_specialty','honors_certificates','self_evaluation','hobbies','order','visibility',
        'spacing','font','theme');
    before_snapshot := before_snapshot ||
      jsonb_build_object('templateBinding', current_row.template_binding);

    INSERT INTO public.resume_config_versions(
      user_id, resume_id, version_name, description, source_type, tags,
      snapshot, base_updated_at, status, projection_reference_date
    ) VALUES (
      owner_id, p_resume_id, '恢复前备份', format('恢复到 V%s 前自动保存', target.version_no),
      'autosave', '["恢复前备份"]'::jsonb, before_snapshot,
      p_expected_revision, 'frozen', reference_day
    ) RETURNING * INTO backup;
  END IF;

  saved := public.save_resume_document(p_resume_id, owner_id, p_document, config, p_expected_heads, p_expected_revision);

  PERFORM private.end_resume_collaboration(p_resume_id);

  INSERT INTO public.resume_config_versions(
    user_id, resume_id, version_name, description, milestone_name, source_type, tags,
    snapshot, content_hash, base_updated_at, status, projection_reference_date,restore_operation_id
  ) VALUES (
    owner_id, p_resume_id, format('从 V%s 恢复', target.version_no),
    CASE WHEN nullif(btrim(target.version_name), '') IS NOT NULL
      THEN format('从「%s」恢复当前内容', target.version_name)
      ELSE format('从 V%s 恢复当前内容', target.version_no) END,
    nullif(btrim(target.milestone_name), ''), 'restore', coalesce(target.tags, '[]'::jsonb),
    restored_snapshot, target.content_hash, p_expected_revision, 'frozen', reference_day,p_operation
  ) RETURNING * INTO restored;

  RETURN jsonb_build_object('operation_id', p_operation, 'resume_id', p_resume_id,
    'replayed', false, 'current', saved,
    'restored', to_jsonb(restored) - 'snapshot',
    'backup', CASE WHEN p_with_backup THEN to_jsonb(backup) - 'snapshot' END);
END;
$$;

REVOKE ALL ON FUNCTION public.restore_resume_version(uuid,uuid,bigint,timestamptz,boolean,jsonb,text[],jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_resume_version(uuid,uuid,bigint,timestamptz,boolean,jsonb,text[],jsonb) TO authenticated;

COMMIT;
