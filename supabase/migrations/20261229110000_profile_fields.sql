begin;
-- release: maintenance

-- 旧页面仍把期望原值和账号放在 gresume_profile_edit 中。只为这种请求校验并移除标记，
-- 避免它进入 Auth 元数据或后续 JWT。旧页面全部退出后再移除该触发器和同名函数。
create or replace trigger guard_profile_edit before update of raw_user_meta_data on auth.users
  for each row when (new.raw_user_meta_data ? 'gresume_profile_edit')
  execute function private.guard_profile_edit();

commit;
