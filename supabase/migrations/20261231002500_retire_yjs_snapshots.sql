BEGIN;
-- release: maintenance

-- 协作改用会话内的 Y.Doc，升级前让正在编辑的房主先保存简历并退出。
DO $drain$
BEGIN
  IF EXISTS (
    SELECT FROM public.resume_comment_collaboration_sessions
    WHERE revoked_at IS NULL AND expires_at > clock_timestamp()
  ) THEN
    RAISE EXCEPTION 'active_collaboration_sessions' USING ERRCODE = '55006';
  END IF;
END;
$drain$;

CREATE FUNCTION private.end_resume_collaboration(p_resume_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  -- 其他标签页可能仍持有有效的租约，正文替换成功时在同一事务终止这些旧会话。
  UPDATE public.resume_comment_collaboration_sessions
    SET revoked_at=clock_timestamp(),updated_at=clock_timestamp()
    WHERE resume_id=p_resume_id AND owner_user_id=auth.uid() AND revoked_at IS NULL;
$$;

CREATE OR REPLACE FUNCTION public.save_resume_field_changes(
  p_resume_id uuid,p_user_id uuid,p_document jsonb,p_config jsonb,
  p_expected_heads text[],p_expected_updated_at timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE receipt jsonb;
BEGIN
  receipt := public.save_resume_document(p_resume_id,p_user_id,p_document,p_config,p_expected_heads,p_expected_updated_at);
  PERFORM private.end_resume_collaboration(p_resume_id);
  RETURN receipt;
END;
$$;
REVOKE ALL ON FUNCTION private.end_resume_collaboration(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.end_resume_collaboration(uuid) TO authenticated;

DROP FUNCTION private.clear_resume_yjs_state(uuid),
  public.load_resume_yjs_state(uuid),public.save_resume_yjs_state(uuid,text,jsonb,text),
  private.resume_yjs_baseline(uuid);
DROP TABLE public.resume_yjs_states,private.resume_yjs_resets;
DROP FUNCTION private.valid_rich_field_hashes(jsonb);
COMMIT;
