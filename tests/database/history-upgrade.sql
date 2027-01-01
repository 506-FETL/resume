-- 旧页面已成功写库但尚未收到响应，简历随后又有编辑。
create temporary table history_upgrade(
  owner_id uuid, resume_id uuid, operation_id uuid, command jsonb, saved jsonb
) on commit drop;

do $prepare$
declare
  own uuid := gen_random_uuid();
  resume uuid := gen_random_uuid();
  op uuid := gen_random_uuid();
  command jsonb;
  saved jsonb;
begin
  insert into auth.users(id) values (own);
  insert into public.resume_config(user_id,resume_id) values (own,resume);
  perform set_config('request.jwt.claim.sub',own::text,true);
  select jsonb_build_object(
    'version_name','升级前保存','tags','[]'::jsonb,'snapshot','{}'::jsonb,
    'projection_reference_date',current_date,'base_updated_at',updated_at
  ) into command from public.resume_config where resume_id=resume;
  set local role authenticated;
  saved := public.save_resume_version_once(own,resume,op,'manual',command);
  reset role;
  update public.resume_config set updated_at = clock_timestamp() where resume_id=resume;
  insert into history_upgrade values (own,resume,op,command,saved);
end
$prepare$;
