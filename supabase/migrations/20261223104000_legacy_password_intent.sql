-- 原地替换以保留动作权限。普通停用链接没有旧意图，不作批量推断。
CREATE OR REPLACE FUNCTION public.change_share_state(
  p_share_id uuid, p_expected_revision bigint, p_action text,
  p_operation_id uuid DEFAULT NULL, p_require_password boolean DEFAULT false
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  actor uuid := auth.uid();
  link public.resume_shares%ROWTYPE;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'authentication required';
  END IF;
  IF p_action = 'cancel_pending' THEN
    PERFORM private.lock_pending_share(actor, p_share_id, p_operation_id);
  END IF;
  SELECT * INTO link FROM public.resume_shares WHERE id = p_share_id AND user_id = actor FOR UPDATE;
  IF NOT FOUND OR link.settings_revision IS DISTINCT FROM p_expected_revision
     OR (link.archived_at IS NOT NULL AND p_action IS DISTINCT FROM 'delete') THEN
    RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'share_settings_conflict';
  END IF;
  IF p_action = 'archive' THEN
    PERFORM public.archive_resume_share(p_share_id, actor);
  ELSIF p_action IN ('delete','cancel_pending') THEN
    IF p_action = 'cancel_pending' AND
       (link.settings_revision <> 0 OR NOT link.password_pending OR link.is_active) THEN
      RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'share_settings_conflict';
    END IF;
    PERFORM public.delete_resume_share_permanently(p_share_id, actor);
  ELSIF p_action IN ('enable','disable') THEN
    IF p_action = 'enable' AND p_require_password AND NOT link.has_password THEN
      -- 仅接管用户尝试启用的旧停用链接。抛出异常会回滚这次接管。
      IF link.is_active THEN
        RAISE EXCEPTION USING ERRCODE = 'PS401', MESSAGE = 'password_required';
      END IF;
      IF NOT link.password_pending THEN
        UPDATE public.resume_shares SET password_pending = true
        WHERE id = link.id RETURNING * INTO link;
      END IF;
      RETURN jsonb_build_object(
        'id', link.id, 'is_active', link.is_active, 'password_pending', link.password_pending,
        'settings_revision', link.settings_revision
      );
    END IF;
    UPDATE public.resume_shares SET is_active = (p_action = 'enable')
    WHERE id = link.id RETURNING * INTO link;
    RETURN jsonb_build_object(
      'is_active', link.is_active, 'has_password', link.has_password,
      'updated_at', link.updated_at, 'view_count', link.view_count,
      'last_viewed_at', link.last_viewed_at, 'settings_revision', link.settings_revision
    );
  ELSE
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid share action';
  END IF;
  RETURN jsonb_build_object('id', p_share_id);
END;
$$;
