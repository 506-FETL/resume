begin;

-- Auth 接受字段补丁。保留只负责同步公开资料的 AFTER 触发器。
drop trigger guard_profile_edit on auth.users;
drop function private.guard_profile_edit();

commit;
