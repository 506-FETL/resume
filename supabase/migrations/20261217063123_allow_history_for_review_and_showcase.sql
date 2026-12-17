-- 审阅与展示可以分享当前内容或固定版本。未设置用途的旧链接保留原规则。
create or replace function public.enforce_resume_share_purpose()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.purpose is distinct from old.purpose then
    raise exception '分享用途不能修改，请创建新的链接';
  end if;

  if new.purpose = 'application' and new.source_kind <> 'history' then
    raise exception '正式投递分享必须固定历史版本';
  end if;

  if new.purpose is not null and new.source_kind = 'history' and not exists (
    select 1 from public.resume_config_versions v
    where v.id = new.version_id and v.id = new.source_version_id
      and v.resume_id = new.resume_id and v.user_id = new.user_id
      and v.status = 'frozen'
  ) then
    raise exception '请选择这份简历已保存的历史版本';
  end if;

  if new.purpose = 'showcase' or not new.show_phone or not new.show_email then
    new.allow_comments := false;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_resume_share_purpose() from public, anon, authenticated;
