-- 文档和表单必须同时可见。始终先锁配置，首次建文档也由这把锁串行化。
CREATE FUNCTION public.save_resume_document(
  p_resume_id uuid,
  p_user_id uuid,
  p_document jsonb,
  p_config jsonb,
  p_expected_heads text[],
  p_expected_updated_at timestamptz DEFAULT '-infinity'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  current_config public.resume_config%ROWTYPE;
  next_config public.resume_config%ROWTYPE;
  previous_heads text[];
  next_heads text[];
  document_bytes bytea;
  replay boolean;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_user_id THEN
    RAISE EXCEPTION '登录账号已改变，请重新登录' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_config) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_document -> 'heads') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_document -> 'document_data') IS DISTINCT FROM 'string'
     OR jsonb_typeof(p_document -> 'document_version') IS DISTINCT FROM 'number'
     OR jsonb_typeof(p_document -> 'metadata') IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION '简历保存参数无效' USING ERRCODE = '22023';
  END IF;

  IF p_config - ARRAY[
    'basics', 'job_intent', 'application_info', 'edu_background',
    'work_experience', 'internship_experience', 'campus_experience',
    'project_experience', 'skill_specialty', 'honors_certificates',
    'self_evaluation', 'hobbies', 'order', 'visibility', 'type',
    'template_binding', 'spacing', 'font', 'theme'
  ]::text[] <> '{}'::jsonb THEN
    RAISE EXCEPTION '包含不可写的简历字段' USING ERRCODE = '22023';
  END IF;

  next_heads := ARRAY(SELECT jsonb_array_elements_text(p_document -> 'heads'));
  document_bytes := decode(p_document ->> 'document_data', 'base64');
  IF cardinality(next_heads) = 0
     OR EXISTS (SELECT FROM unnest(next_heads) h WHERE h IS NULL OR h !~ '^[0-9a-f]{64}$')
     OR substring(document_bytes FROM 1 FOR 4) <> '\x856f4a83'::bytea
     OR (p_document ->> 'document_version')::integer < 1 THEN
    RAISE EXCEPTION '简历文档格式无效' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO current_config FROM public.resume_config
  WHERE resume_id = p_resume_id AND user_id = p_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '找不到可保存的简历' USING ERRCODE = '42501';
  END IF;

  SELECT heads INTO previous_heads FROM public.automerge_documents
  WHERE resume_id = p_resume_id AND user_id = p_user_id
  FOR UPDATE;

  -- 回执丢失后重发同一份内容，返回已有行且不改变更新时间。
  replay := previous_heads IS NOT DISTINCT FROM next_heads AND NOT EXISTS (
    SELECT FROM jsonb_each(p_config) AS field
    WHERE to_jsonb(current_config) -> field.key IS DISTINCT FROM field.value
  );

  IF NOT replay THEN
    IF previous_heads IS DISTINCT FROM p_expected_heads
       OR (p_expected_updated_at IS DISTINCT FROM '-infinity'::timestamptz
           AND current_config.updated_at IS DISTINCT FROM p_expected_updated_at) THEN
      RAISE EXCEPTION '简历已在其他位置更新，请重新加载后再保存' USING ERRCODE = '40001';
    END IF;

    INSERT INTO public.automerge_documents AS d (
      resume_id, user_id, document_data, heads, document_version, change_count, metadata
    ) VALUES (
      p_resume_id, p_user_id, document_bytes, next_heads,
      (p_document ->> 'document_version')::integer, 0, p_document -> 'metadata'
    )
    ON CONFLICT (resume_id) DO UPDATE SET
      document_data = EXCLUDED.document_data,
      heads = EXCLUDED.heads,
      document_version = EXCLUDED.document_version,
      change_count = EXCLUDED.change_count,
      metadata = EXCLUDED.metadata
    WHERE d.user_id = p_user_id AND d.heads IS NOT DISTINCT FROM p_expected_heads;

    IF NOT FOUND THEN
      RAISE EXCEPTION '简历已更新，请重新加载' USING ERRCODE = '40001';
    END IF;

    -- 空补丁仅用于首次建立协作文档或补齐旧文档绑定，不触碰表单时间。
    IF p_config <> '{}'::jsonb THEN
      next_config := jsonb_populate_record(current_config, p_config);
      UPDATE public.resume_config SET
        basics = next_config.basics,
        job_intent = next_config.job_intent,
        application_info = next_config.application_info,
        edu_background = next_config.edu_background,
        work_experience = next_config.work_experience,
        internship_experience = next_config.internship_experience,
        campus_experience = next_config.campus_experience,
        project_experience = next_config.project_experience,
        skill_specialty = next_config.skill_specialty,
        honors_certificates = next_config.honors_certificates,
        self_evaluation = next_config.self_evaluation,
        hobbies = next_config.hobbies,
        "order" = next_config."order",
        visibility = next_config.visibility,
        type = next_config.type,
        template_binding = next_config.template_binding,
        spacing = next_config.spacing,
        font = next_config.font,
        theme = next_config.theme
      WHERE resume_id = p_resume_id AND user_id = p_user_id
      RETURNING * INTO STRICT current_config;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'resume_id', current_config.resume_id,
    'updated_at', current_config.updated_at,
    'display_name', current_config.display_name,
    'description', current_config.description,
    'type', current_config.type
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_resume_document(uuid, uuid, jsonb, jsonb, text[], timestamptz)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_resume_document(uuid, uuid, jsonb, jsonb, text[], timestamptz)
  TO authenticated;
