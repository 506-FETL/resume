begin;
-- release: maintenance

-- 受控升级时旧页面与 Edge 均已退出。保留仍有内容的旧表和原有行级权限。
drop trigger guard_profile_edit on auth.users;
drop function private.guard_profile_edit(), public.truncate_ai_messages(uuid,uuid,uuid),
  public.get_share_management_page(text,uuid[],text,integer);

do $$
begin
  if not exists (select from public.resume_comment_scope_version_migrations) then
    drop table public.resume_comment_scope_version_migrations;
  end if;
  if not exists (select from public.ai_usage_logs) then
    drop table public.ai_usage_logs;
  end if;
  if not exists (select from public.resume_templates) then
    drop table public.resume_templates;
  end if;
end
$$;

commit;
