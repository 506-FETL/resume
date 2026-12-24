-- 普通保存若先占用 (resume_id, version_no) 再等父行外键检查，
-- 会与已锁简历、尚未取号的分享冻结相互等待。所有写入先锁同一份简历。
CREATE OR REPLACE FUNCTION public.set_resume_config_version_no()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  PERFORM 1 FROM public.resume_config
  WHERE resume_id = NEW.resume_id AND user_id = NEW.user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'resume not accessible';
  END IF;

  -- 单独发起查询，在默认读已提交隔离级别下看到等待期间提交的版本。
  SELECT coalesce(max(version_no), 0) + 1 INTO NEW.version_no
  FROM public.resume_config_versions
  WHERE resume_id = NEW.resume_id AND user_id = NEW.user_id;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_resume_config_version_no()
  FROM PUBLIC, anon, authenticated;

-- 删除历史版本后把回执保留为已失效，不能让旧请求重新生成版本。
-- 只存命令摘要，不再复制简历正文。账号删除时一并清理。
CREATE TABLE private.share_freeze_receipts (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  operation_id uuid NOT NULL,
  resume_id uuid NOT NULL,
  command_digest bytea NOT NULL,
  version_id bigint UNIQUE REFERENCES public.resume_config_versions(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, operation_id)
);

ALTER TABLE private.share_freeze_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.share_freeze_receipts FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.freeze_share_version(
  p_resume_id uuid,
  p_operation_id uuid,
  p_version_name text,
  p_company_id uuid,
  p_snapshot jsonb,
  p_projection_reference_date date
)
RETURNS SETOF public.resume_config_versions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET lock_timeout = '3s'
ROWS 1
AS $$
DECLARE
  actor uuid := auth.uid();
  intent bytea;
  receipt private.share_freeze_receipts%ROWTYPE;
  frozen public.resume_config_versions%ROWTYPE;
BEGIN
  IF actor IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'authentication required';
  END IF;
  IF p_operation_id IS NULL OR p_resume_id IS NULL
     OR jsonb_typeof(p_snapshot) IS DISTINCT FROM 'object'
     OR p_projection_reference_date IS NULL OR NOT isfinite(p_projection_reference_date)
     OR nullif(btrim(p_version_name), '') IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid freeze command';
  END IF;

  -- 与删除、版本编号和发布事务一致，先锁定当前账号的简历。
  PERFORM 1 FROM public.resume_config
  WHERE resume_id = p_resume_id AND user_id = actor FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'resume not found';
  END IF;

  intent := sha256(convert_to(jsonb_build_array(
    p_version_name, p_company_id, p_snapshot, p_projection_reference_date
  )::text, 'UTF8'));
  SELECT * INTO receipt FROM private.share_freeze_receipts
  WHERE user_id = actor AND operation_id = p_operation_id;

  IF FOUND THEN
    IF receipt.resume_id <> p_resume_id OR receipt.command_digest <> intent THEN
      RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'freeze intent changed';
    END IF;

    SELECT * INTO frozen FROM public.resume_config_versions
    WHERE id = receipt.version_id AND resume_id = p_resume_id
      AND user_id = actor AND status = 'frozen'
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = 'PS410', MESSAGE = 'frozen version unavailable';
    END IF;
    IF frozen.snapshot IS DISTINCT FROM p_snapshot
       OR frozen.projection_reference_date IS DISTINCT FROM p_projection_reference_date
       OR frozen.company_id IS DISTINCT FROM p_company_id THEN
      RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'frozen version changed';
    END IF;

    RETURN NEXT frozen;
    RETURN;
  END IF;

  IF p_company_id IS NOT NULL THEN
    PERFORM 1 FROM public.company
    WHERE id = p_company_id AND user_id = actor AND resume_id = p_resume_id
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'job does not match resume';
    END IF;
  END IF;

  INSERT INTO public.resume_config_versions (
    user_id, resume_id, version_name, company_id,
    snapshot, status, projection_reference_date
  ) VALUES (
    actor, p_resume_id, p_version_name, p_company_id,
    p_snapshot, 'frozen', p_projection_reference_date
  ) RETURNING * INTO frozen;

  -- 同一操作号若在另一份简历上并发提交，冲突会回滚本事务的新版本。
  INSERT INTO private.share_freeze_receipts (
    user_id, operation_id, resume_id, command_digest, version_id
  ) VALUES (
    actor, p_operation_id, p_resume_id, intent, frozen.id
  ) ON CONFLICT (user_id, operation_id) DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'PS409', MESSAGE = 'freeze intent changed';
  END IF;

  RETURN NEXT frozen;
END;
$$;

REVOKE ALL ON FUNCTION public.freeze_share_version(uuid, uuid, text, uuid, jsonb, date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.freeze_share_version(uuid, uuid, text, uuid, jsonb, date)
  TO authenticated;
