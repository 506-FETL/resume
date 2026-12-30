BEGIN;
-- release: maintenance

-- 只修复旧稿配置，不改用户的编辑时间、历史快照或已绑定的模板版本。
ALTER TABLE public.resume_config DISABLE TRIGGER update_resume_config_updated_at;
DO $$
DECLARE
  default_binding jsonb;
BEGIN
  SELECT jsonb_build_object('source','official','templateId',template_id,'templateVersion',current_version)
    INTO STRICT default_binding
    FROM public.official_resume_template_catalog WHERE template_id='default' AND listed;

  UPDATE public.resume_config SET template_binding=default_binding
  WHERE NOT coalesce(
    template_binding->>'source'='official'
    AND jsonb_typeof(template_binding->'templateId')='string'
    AND template_binding->>'templateId' ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    AND length(template_binding->>'templateId') <= 80
    AND jsonb_typeof(template_binding->'templateVersion')='number'
    AND template_binding->>'templateVersion' ~ '^[1-9][0-9]*(\.0+)?$'
    AND template_binding->'templateVersion' <= '9007199254740991'::jsonb
    AND template_binding - ARRAY['source','templateId','templateVersion']='{}', false);
END;
$$;
ALTER TABLE public.resume_config ENABLE TRIGGER update_resume_config_updated_at;

COMMIT;
