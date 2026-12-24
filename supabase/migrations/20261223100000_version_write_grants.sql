-- 只允许带回执的 SECURITY DEFINER 入口调用旧版写入函数。
-- 待不带操作编号的客户端退出后执行，保留内部函数和旧回执。
revoke execute on function
  public.create_next_resume_version(uuid, text),
  public.freeze_share_version(uuid, uuid, text, uuid, jsonb, date)
from public, anon, authenticated;
