BEGIN;
-- release: maintenance

-- 旧库尚有待办时只留给 recover_ats_progress 调用，普通采纳不再检查正文哈希。
REVOKE EXECUTE ON FUNCTION public.apply_ats_suggestions(bigint,uuid,jsonb) FROM authenticated;
DO $$
BEGIN
  IF to_regclass('private.ats_progress_receipts') IS NULL THEN
    DROP FUNCTION public.apply_ats_suggestions(bigint,uuid,jsonb),
      private.apply_ats_suggestions(bigint,uuid,jsonb),
      private.ats_progress_intent(bigint,jsonb),
      private.ats_saved_change(private.ats_suggestion_check,jsonb,jsonb);
    DROP TYPE private.ats_suggestion_check;
  END IF;
END;
$$;

CREATE FUNCTION public.set_ats_suggestions(p_report bigint,p_resume uuid,p_changes jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result jsonb;
  change jsonb;
  position integer;
BEGIN
  SELECT findings INTO result FROM public.ats
    WHERE id = p_report AND resume_id = p_resume AND user_id = auth.uid()
      AND private.current_user_owns_resume(resume_id) FOR UPDATE;
  IF result IS NULL OR coalesce(jsonb_array_length(p_changes),0) = 0 THEN
    RAISE EXCEPTION 'ats_progress_conflict' USING ERRCODE = 'PS409';
  END IF;

  FOR change IN SELECT value FROM jsonb_array_elements(p_changes) LOOP
    SELECT ordinality - 1 INTO position
      FROM jsonb_array_elements(result -> (change->>'severity')) WITH ORDINALITY
      WHERE change->>'severity' IN ('high','medium','low') AND btrim(value->>'id') = change->>'id';
    IF NOT FOUND OR jsonb_typeof(change->'suggestions') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'ats_progress_conflict' USING ERRCODE = 'PS409';
    END IF;
    result := jsonb_set(result,ARRAY[change->>'severity',position::text,'fix','suggestions'],change->'suggestions');
  END LOOP;

  UPDATE public.ats SET findings = result WHERE id = p_report;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.set_ats_suggestions(bigint,uuid,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.set_ats_suggestions(bigint,uuid,jsonb) TO authenticated;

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

  PERFORM private.end_resume_collaboration(p_resume_id);

  findings := public.set_ats_suggestions(p_report, p_resume_id, p_changes);

  RETURN receipt || jsonb_build_object(
    'ats', jsonb_build_object('status', 'saved', 'findings', findings)
  );
END;
$$;

COMMIT;
