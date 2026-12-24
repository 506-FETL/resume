begin;

-- 正文仍按调用者身份提交。成功时直接确认报告，保留原文档回执的全部字段。
create or replace function public.save_resume_with_ats_progress(
  p_resume_id uuid, p_user_id uuid, p_document jsonb, p_config jsonb, p_expected_heads text[],
  p_expected_updated_at timestamptz, p_report bigint, p_changes jsonb
) returns jsonb language plpgsql security invoker set search_path = '' set lock_timeout = '3s' as $$
declare
  receipt jsonb;
  findings jsonb;
begin
  receipt := public.save_resume_document(
    p_resume_id,p_user_id,p_document,p_config,p_expected_heads,p_expected_updated_at
  );

  begin
    findings := public.apply_ats_suggestions(p_report,p_resume_id,p_changes);
  exception when lock_not_available then
    -- 仅允许报告侧的锁等待失败。重新按原建议核实已保存的正文，登记失败则整笔回滚。
    perform private.register_ats_progress(p_report,p_resume_id,p_changes);
    return receipt || jsonb_build_object('ats',jsonb_build_object('status','pending'));
  end;

  return receipt || jsonb_build_object(
    'ats',jsonb_build_object('status','saved','findings',findings)
  );
end;
$$;

commit;
