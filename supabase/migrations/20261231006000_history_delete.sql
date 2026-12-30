BEGIN;
-- release: maintenance

DROP FUNCTION public.delete_confirmed_history_version(uuid,uuid,bigint,timestamptz,jsonb),
  public.prepare_history_version_deletion(bigint,jsonb);

CREATE FUNCTION public.delete_history_version(p_version_id bigint)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  PERFORM FROM public.resume_config_versions
    WHERE id=p_version_id AND user_id=auth.uid() AND status='frozen' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'version_unavailable' USING ERRCODE='P0002'; END IF;

  IF EXISTS (SELECT FROM public.resume_shares WHERE version_id=p_version_id OR source_version_id=p_version_id)
    THEN RAISE EXCEPTION 'version_in_use' USING ERRCODE='PS412'; END IF;

  DELETE FROM public.resume_config_versions WHERE id=p_version_id;
  RETURN p_version_id;
END;
$$;
REVOKE ALL ON FUNCTION public.delete_history_version(bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.delete_history_version(bigint) TO authenticated;
COMMIT;
