BEGIN;
-- release: maintenance

-- 恢复本身已经写入历史，直接在该行保留操作号。迁移既有回执时保留原版本时间。
ALTER TABLE public.resume_config_versions ADD COLUMN restore_operation_id uuid;
ALTER TABLE public.resume_config_versions DISABLE TRIGGER update_resume_config_versions_updated_at;
UPDATE public.resume_config_versions v SET restore_operation_id=r.operation_id
  FROM private.resume_restore_receipts r
  WHERE v.user_id=r.owner_id AND v.resume_id=r.resume_id AND v.id=r.restored_id;
ALTER TABLE public.resume_config_versions ENABLE TRIGGER update_resume_config_versions_updated_at;
CREATE UNIQUE INDEX resume_restore_operation ON public.resume_config_versions(user_id,restore_operation_id)
  WHERE restore_operation_id IS NOT NULL;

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

  IF EXISTS (SELECT FROM public.resume_config_versions
    WHERE user_id=p_owner AND resume_id=p_resume_id AND restore_operation_id=p_operation) THEN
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

  -- 旧快照允许补默认值与条目标识。已有正文不能被客户端的另一份内容替换。
  IF EXISTS (
    SELECT FROM jsonb_each(target.snapshot #- '{basics,photo}') f
    WHERE p_snapshot ? f.key AND jsonb_typeof(f.value) = 'object'
      AND f.key NOT IN ('spacing','visibility','font','theme','templateBinding')
      AND NOT p_snapshot->f.key @> f.value
  ) THEN RAISE EXCEPTION 'restore_target_changed' USING ERRCODE = 'PS409'; END IF;
  restored_snapshot := jsonb_set(p_snapshot,'{basics,photo}',coalesce(target.snapshot#>'{basics,photo}','null'));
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

  PERFORM private.end_resume_collaboration(p_resume_id);

  INSERT INTO public.resume_config_versions(
    user_id, resume_id, version_name, description, milestone_name, source_type, tags,
    snapshot, content_hash, base_updated_at, status, projection_reference_date,restore_operation_id
  ) VALUES (
    p_owner, p_resume_id, format('从 V%s 恢复', target.version_no),
    CASE WHEN nullif(btrim(target.version_name), '') IS NOT NULL
      THEN format('从「%s」恢复当前内容', target.version_name)
      ELSE format('从 V%s 恢复当前内容', target.version_no) END,
    nullif(btrim(target.milestone_name), ''), 'restore', coalesce(target.tags, '[]'::jsonb),
    restored_snapshot, p_content_hash, p_expected_revision, 'frozen', reference_day,p_operation
  ) RETURNING * INTO restored;

  RETURN jsonb_build_object('operation_id', p_operation, 'resume_id', p_resume_id,
    'target_id', p_target_id, 'target_no', p_target_no, 'replayed', false, 'current', saved,
    'restored', to_jsonb(restored) - 'snapshot',
    'backup', CASE WHEN p_with_backup THEN to_jsonb(backup) - 'snapshot' END);
END;
$$;

create or replace function public.list_history_version_page(
  p_resume_id uuid, p_keyword text, p_source text, p_milestone_only boolean,
  p_oldest_first boolean, p_page integer
) returns jsonb language sql stable security invoker set search_path = ''
as $$
  with matches as not materialized (
    select v.id, v.version_no, v.version_name, v.description, v.milestone_name,
      v.source_type, v.tags, v.created_at, v.updated_at, v.company_id, v.submitted_at,
      v.projection_reference_date
    from public.resume_config_versions v
    where v.user_id = (select auth.uid()) and v.resume_id = p_resume_id
      and v.status = 'frozen'
      and (p_source = 'all' or v.source_type = p_source)
      and (not p_milestone_only or nullif(btrim(v.milestone_name), '') is not null)
      and (p_keyword = '' or strpos(lower(concat_ws(E'\n',
        coalesce(nullif(btrim(v.version_name), ''), '版本 V' || v.version_no),
        coalesce(v.description, ''), coalesce(v.milestone_name, ''),
        (select string_agg(btrim(tag), E'\n' order by pos)
         from jsonb_array_elements_text(v.tags) with ordinality as tag_items(tag,pos)
         where btrim(tag) <> '')
      )), lower(p_keyword)) > 0)
  ), page as (
    select m.* from matches m
    order by case when p_oldest_first then m.version_no end asc, m.version_no desc
    limit 10 offset (greatest(p_page, 0)::bigint * 10)
  )
  select jsonb_build_object(
    'total', (select count(*) from matches),
    'latest', (select jsonb_build_object('id', v.id, 'version_no', v.version_no, 'content_hash', v.content_hash)
      from public.resume_config_versions v where v.user_id = (select auth.uid())
        and v.resume_id = p_resume_id and v.status = 'frozen' order by v.version_no desc limit 1),
    'items', coalesce((select jsonb_agg(to_jsonb(p) order by
      case when p_oldest_first then p.version_no end asc, p.version_no desc)
      from page p), '[]'::jsonb)
  )
$$;

DROP FUNCTION public.pending_resume_restores(uuid), public.acknowledge_resume_restores(uuid,uuid[]),
  public.inspect_resume_restore(uuid,uuid,uuid,bigint,integer,timestamptz,timestamptz,boolean);
DROP TABLE private.resume_restore_receipts;
DROP FUNCTION private.verified_restore_snapshot(jsonb,jsonb),private.verify_legacy_restore_2026(jsonb,jsonb);
COMMIT;
