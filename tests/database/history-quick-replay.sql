-- 快捷保存会切换活动版本。操作号必须绑定原简历和提交的版本名，旧页面还会传入保存前基线。
do $test$
declare
  own uuid := gen_random_uuid();
  first_resume uuid := gen_random_uuid();
  second_resume uuid := gen_random_uuid();
  op uuid := gen_random_uuid();
  old_op uuid := gen_random_uuid();
  command jsonb := '{"version_name":"投递版"}';
  old_command jsonb;
  result jsonb;
  repeated jsonb;
  other_active bigint;
begin
  insert into auth.users(id) values (own);
  insert into public.resume_config(user_id,resume_id) values (own,first_resume),(own,second_resume);
  -- 同一测试事务先创建再冻结，必须在首次冻结前校验初始化时的活动版本。
  set constraints public.validate_resume_current_version immediate;
  select current_version_id into strict other_active from public.resume_config where resume_id=second_resume;
  perform set_config('request.jwt.claim.sub',own::text,true);
  set local role authenticated;
  select jsonb_build_object(
    'version_name','手动保存','base_updated_at',updated_at,'snapshot','{}'::jsonb,'tags','[]'::jsonb,
    'projection_reference_date',current_date
  ) into strict old_command from public.resume_config where resume_id=first_resume;
  perform public.save_resume_version_once(own,first_resume,null,'manual',
    old_command || jsonb_build_object('projection_reference_date',current_date-1));
  result := public.save_resume_version_once(own,first_resume,gen_random_uuid(),'manual',old_command);
  assert result#>>'{version,projection_reference_date}'=current_date::text;
  result := public.save_resume_version_once(own,first_resume,op,'quick',command);
  begin
    perform public.save_resume_version_once(own,second_resume,op,'quick',command);
    raise exception '同号不能切换另一份简历的活动版本';
  exception when sqlstate 'PS409' then null;
  end;
  begin
    perform public.save_resume_version_once(own,first_resume,op,'quick','{"version_name":"另一版本"}');
    raise exception '同号不能绑定两个名称';
  exception when sqlstate 'PS409' then null;
  end;
  repeated := public.save_resume_version_once(own,first_resume,op,'quick',command);
  assert repeated->'active_id'=result->'active_id' and (repeated->>'replayed')::boolean;
  assert (select current_version_id from public.resume_config where resume_id=second_resume)=other_active;
  select jsonb_build_object('version_name',null,'active_id',current_version_id,'base_updated_at',updated_at)
    into strict old_command from public.resume_config where resume_id=second_resume;
  result := public.save_resume_version_once(own,second_resume,old_op,'quick',old_command);
  repeated := public.save_resume_version_once(own,second_resume,old_op,'quick',old_command);
  assert repeated->'active_id'=result->'active_id' and (repeated->>'replayed')::boolean;
  assert (repeated#>>'{version,id}')::bigint=other_active;
  reset role;
  set constraints public.validate_resume_current_version deferred;
end
$test$;
