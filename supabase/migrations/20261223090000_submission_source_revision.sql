begin;

-- save_job_submission_material 在投递锁内先核实原回执，再以 FOR SHARE 读取当前简历。
-- 新建才触发这道约束，旧请求仍可核实。原件更正由原事务单独检查。
create function private.check_submission_source_revision()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  expected text := new.request_payload #>> '{input,sourceUpdatedAt}';
begin
  if expected is null or not exists (
    select 1 from public.resume_config r
    where r.resume_id = new.resume_id and r.user_id = new.user_id
      and r.updated_at = expected::timestamptz
    for share
  ) then
    raise exception 'material_source_changed' using errcode = '23505';
  end if;
  return new;
end;
$$;

revoke all on function private.check_submission_source_revision()
  from public, anon, authenticated, service_role;

create trigger check_submission_source_revision
before insert on public.job_submissions
for each row when (new.material_kind = 'platform' and new.version_id is null)
execute function private.check_submission_source_revision();

commit;
