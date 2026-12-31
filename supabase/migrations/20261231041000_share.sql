begin;
-- release: maintenance

-- 新链接建链时即设密。仍待设密的旧链接须先设密或归档，不能在升级后允许无密码启用。
DO $$
BEGIN
  IF EXISTS (SELECT FROM public.resume_shares WHERE password_pending AND archived_at IS NULL) THEN
    RAISE EXCEPTION USING ERRCODE = '55006', MESSAGE = 'unfinished_share_password';
  END IF;
END;
$$;

DROP TRIGGER require_share_password ON public.resume_shares;
DROP FUNCTION private.require_share_password();
DROP FUNCTION public.change_share_state(uuid,bigint,text,boolean);
ALTER TABLE public.resume_shares DROP COLUMN password_pending;

CREATE OR REPLACE FUNCTION private.track_share_settings_revision()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.settings_revision := OLD.settings_revision;
  IF ROW(NEW.label, NEW.expires_at, NEW.allow_comments, NEW.show_phone, NEW.show_email,
         NEW.password_hash, NEW.is_active, NEW.archived_at)
     IS DISTINCT FROM
     ROW(OLD.label, OLD.expires_at, OLD.allow_comments, OLD.show_phone, OLD.show_email,
         OLD.password_hash, OLD.is_active, OLD.archived_at)
     OR (OLD.current_release_id IS NOT NULL AND NEW.current_release_id IS DISTINCT FROM OLD.current_release_id) THEN
    NEW.settings_revision := OLD.settings_revision + 1;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_share_settings(
  p_owner_id uuid, p_share_id uuid, p_expected_revision bigint, p_patch jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  result jsonb;
BEGIN
  IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR p_patch = '{}'::jsonb
     OR p_patch - ARRAY['label','expires_at','show_phone','show_email','allow_comments','password_hash'] <> '{}'::jsonb THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid_share_settings';
  END IF;

  UPDATE public.resume_shares AS s SET
    label = CASE WHEN p_patch ? 'label' THEN p_patch->>'label' ELSE s.label END,
    expires_at = CASE WHEN p_patch ? 'expires_at' THEN (p_patch->>'expires_at')::timestamptz ELSE s.expires_at END,
    show_phone = coalesce((p_patch->>'show_phone')::boolean, s.show_phone),
    show_email = coalesce((p_patch->>'show_email')::boolean, s.show_email),
    allow_comments = coalesce((p_patch->>'allow_comments')::boolean, s.allow_comments),
    password_hash = CASE WHEN p_patch ? 'password_hash' THEN p_patch->>'password_hash' ELSE s.password_hash END
  WHERE s.id = p_share_id AND s.user_id = p_owner_id AND s.archived_at IS NULL
    AND s.settings_revision = p_expected_revision
  RETURNING jsonb_build_object(
    'current_release_id', s.current_release_id, 'version_id', s.version_id,
    'label', s.label, 'expires_at', s.expires_at, 'updated_at', s.updated_at,
    'show_phone', s.show_phone, 'show_email', s.show_email, 'has_password', s.has_password,
    'is_active', s.is_active, 'allow_comments', s.allow_comments, 'settings_revision', s.settings_revision
  ) INTO result;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'share_settings_conflict';
  END IF;
  RETURN result;
END;
$$;

CREATE FUNCTION public.change_share_state(
  p_share_id uuid, p_expected_revision bigint, p_action text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  actor uuid := auth.uid();
  link public.resume_shares%ROWTYPE;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'authentication required';
  END IF;
  SELECT * INTO link FROM public.resume_shares WHERE id = p_share_id AND user_id = actor FOR UPDATE;
  IF NOT FOUND OR link.settings_revision IS DISTINCT FROM p_expected_revision
     OR (link.archived_at IS NOT NULL AND p_action IS DISTINCT FROM 'delete') THEN
    RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'share_settings_conflict';
  END IF;
  IF p_action = 'archive' THEN
    PERFORM public.archive_resume_share(p_share_id, actor);
    SELECT * INTO STRICT link FROM public.resume_shares WHERE id = p_share_id AND user_id = actor;
    RETURN jsonb_build_object('archived_at', link.archived_at, 'updated_at', link.updated_at,
      'is_active', link.is_active, 'settings_revision', link.settings_revision);
  ELSIF p_action = 'delete' THEN
    PERFORM public.delete_resume_share_permanently(p_share_id, actor);
  ELSIF p_action IN ('enable','disable') THEN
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

REVOKE ALL ON FUNCTION public.change_share_state(uuid,bigint,text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.change_share_state(uuid,bigint,text) TO authenticated;

commit;
