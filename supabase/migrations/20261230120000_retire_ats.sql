begin;
-- release: maintenance

-- 有未补记报告的自托管库保留原恢复入口，绝不丢弃用户尚未确认的建议。
do $retire$
begin
  if exists (select from private.ats_progress_receipts) then return; end if;

  drop function public.pending_ats_progress(bigint,uuid), public.recover_ats_progress(bigint,uuid,uuid[]);
  drop table private.ats_progress_receipts;

  create or replace function public.apply_ats_suggestions(
  p_report bigint,
  p_resume uuid,
  p_changes jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  config jsonb;
  original jsonb;
  result jsonb;
  change jsonb;
  task private.ats_suggestion_check;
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
end
$retire$;

commit;
