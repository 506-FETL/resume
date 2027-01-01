BEGIN;
-- release: maintenance

DROP FUNCTION IF EXISTS public.transition_resume_variant(uuid,timestamptz,text,text,jsonb);

CREATE OR REPLACE FUNCTION private.resume_deletion_impact(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT jsonb_build_object(
    'versions', (SELECT count(*) FROM public.resume_config_versions WHERE resume_id=p_id AND status='frozen'),
    'shares', (SELECT count(*) FROM public.resume_shares WHERE resume_id=p_id),
    'comments', (SELECT count(*) FROM public.resume_comment_scopes s
      JOIN public.resume_comment_threads t ON t.scope_id=s.id
      JOIN public.resume_comments c ON c.thread_id=t.id
      WHERE s.resume_id=p_id AND t.deleted_at IS NULL AND c.deleted_at IS NULL),
    'jobs', (SELECT count(*) FROM public.company WHERE resume_id=p_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.delete_confirmed_resumes(p_owner uuid, p_targets jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  matched uuid[];
  result jsonb;
BEGIN
  IF auth.uid() IS NULL OR p_owner IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'account_changed' USING errcode='42501';
  END IF;

  -- 只核对简历本身。先解除分享对冻结版本的引用，再级联删除版本和评论。
  SELECT array_agg(r.resume_id) INTO matched FROM (
    SELECT c.resume_id FROM public.resume_config c
    JOIN jsonb_to_recordset(p_targets) t(id uuid, revision timestamptz)
      ON c.resume_id=t.id AND coalesce(c.updated_at,c.created_at)=t.revision
    WHERE c.user_id=p_owner FOR UPDATE OF c
  ) r;

  DELETE FROM public.resume_shares WHERE user_id=p_owner AND resume_id=ANY(matched);
  DELETE FROM public.resume_config WHERE user_id=p_owner AND resume_id=ANY(matched);

  SELECT jsonb_agg(jsonb_build_object('id',t.id,'status',
    CASE WHEN t.id=ANY(matched) THEN 'removed'
         WHEN c.resume_id IS NOT NULL THEN 'changed' ELSE 'unavailable' END))
    INTO result FROM jsonb_to_recordset(p_targets) t(id uuid)
    LEFT JOIN public.resume_config c ON c.resume_id=t.id AND c.user_id=p_owner;
  RETURN result;
END;
$$;

COMMIT;
