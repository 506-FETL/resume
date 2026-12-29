BEGIN;

-- 降级 B 档 ATS 进度回执（零停机增量迁移）：
-- 1. save_resume_with_ats_progress 去除 lock_not_available 登记待办分支，任意异常整笔回滚，并同事务清除过期 Yjs 状态。
-- 2. apply_ats_suggestions 保留正文核对不变量，不再依赖回执表清理。
-- 旧表 private.ats_progress_receipts 与 pending/recover RPC 待新前端全量发布后在维护窗口回收。
CREATE OR REPLACE FUNCTION public.save_resume_with_ats_progress(
  p_resume_id uuid, p_user_id uuid, p_document jsonb, p_config jsonb, p_expected_heads text[],
  p_expected_updated_at timestamptz, p_report bigint, p_changes jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  receipt jsonb;
  findings jsonb;
BEGIN
  receipt := public.save_resume_document(
    p_resume_id, p_user_id, p_document, p_config, p_expected_heads, p_expected_updated_at
  );

  DELETE FROM public.resume_yjs_states
  WHERE resume_id = p_resume_id AND user_id = p_user_id;

  findings := public.apply_ats_suggestions(p_report, p_resume_id, p_changes);

  RETURN receipt || jsonb_build_object(
    'ats', jsonb_build_object('status', 'saved', 'findings', findings)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_ats_suggestions(
  p_report bigint,
  p_resume uuid,
  p_changes jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  config jsonb;
  original jsonb;
  result jsonb;
  change jsonb;
  task private.ats_progress_receipts;
  path text[];
BEGIN
  SELECT to_jsonb(c) INTO config FROM public.resume_config c
    WHERE c.user_id = auth.uid() AND c.resume_id = p_resume FOR UPDATE;
  SELECT a.findings INTO original FROM public.ats a
    WHERE a.id = p_report AND a.user_id = auth.uid() AND a.resume_id = p_resume FOR UPDATE;
  IF config IS NULL OR original IS NULL THEN
    RAISE EXCEPTION 'ats_progress_conflict' USING ERRCODE = 'PS409';
  END IF;

  result := private.apply_ats_suggestions(p_report, p_resume, p_changes);
  IF result = original THEN RETURN result; END IF;

  FOR change IN SELECT value FROM jsonb_array_elements(p_changes) LOOP
    task := private.ats_progress_intent(p_report, change);
    path := ARRAY[task.severity, task.finding::text, 'fix', 'suggestions'];
    IF task.ordinal <> -1 THEN path := array_append(path, task.ordinal::text); END IF;
    IF (result #> path) IS NOT DISTINCT FROM (original #> path) THEN CONTINUE; END IF;

    IF private.ats_saved_change(task, original, config) IS NULL THEN
      RAISE EXCEPTION 'ats_progress_conflict' USING ERRCODE = 'PS409';
    END IF;
  END LOOP;

  RETURN result;
END;
$$;

COMMIT;
