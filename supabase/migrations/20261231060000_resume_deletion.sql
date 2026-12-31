BEGIN;
-- release: maintenance

DROP FUNCTION public.prepare_resume_deletion(uuid, uuid[]);
DROP FUNCTION public.delete_confirmed_resumes(uuid, jsonb);

CREATE FUNCTION public.prepare_resume_deletion(p_resume_ids uuid[]) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_object_agg(resume_id, private.resume_deletion_impact(resume_id)), '{}')
  FROM public.resume_config
  WHERE user_id = auth.uid() AND resume_id = ANY(p_resume_ids);
$$;

CREATE FUNCTION public.delete_confirmed_resumes(p_resume_ids uuid[]) RETURNS uuid[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE deleted_ids uuid[];
BEGIN
  -- 先解除分享对冻结版本的引用，删除简历时由外键清理历史和岗位关联。
  DELETE FROM public.resume_shares
  WHERE user_id = auth.uid() AND resume_id = ANY(p_resume_ids);

  WITH removed AS (
    DELETE FROM public.resume_config
    WHERE user_id = auth.uid() AND resume_id = ANY(p_resume_ids)
    RETURNING resume_id
  ) SELECT coalesce(array_agg(resume_id), '{}') INTO deleted_ids FROM removed;
  RETURN deleted_ids;
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_resume_deletion(uuid[]), public.delete_confirmed_resumes(uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.prepare_resume_deletion(uuid[]), public.delete_confirmed_resumes(uuid[]) TO authenticated;

COMMIT;
