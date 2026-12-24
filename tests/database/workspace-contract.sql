-- 在原工作台迁移和历史签名等价性验证之后执行。
do $test$
declare
  own uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  resume uuid := gen_random_uuid();
  alt uuid := gen_random_uuid();
  result jsonb;
  signature regprocedure := 'public.get_workspace_insights(uuid,date,timestamptz,date,timestamptz[],text[],text[],text[])';
begin
  assert to_regprocedure('public.get_workspace_insights(uuid,date,timestamptz,date,timestamptz[],text[],text[])') is null;
  assert has_function_privilege('authenticated', signature, 'execute');
  assert not has_function_privilege('anon', signature, 'execute');
  assert not has_function_privilege('service_role', signature, 'execute');

  insert into auth.users (id) values (own), (other);
  insert into public.resume_config (user_id,resume_id,display_name)
    values (own,resume,'本人'),(other,alt,'其他账户');
  insert into public.resume_config_versions (user_id,resume_id,snapshot,created_at)
    select own,resume,'{"secret":true}',now() from generate_series(1,6);
  insert into public.resume_config_versions (user_id,resume_id,snapshot,created_at)
    values (other,alt,'{}',now() + interval '1 day');

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',own::text,true);
  result := public.get_workspace_insights(own, current_date, now(), current_date, null, '{}', '{}', '{versions}');
  assert result - 'versions' = '{}'::jsonb;
  assert jsonb_array_length(result->'versions') = 5;
  assert not exists (
    select from jsonb_array_elements(result->'versions') as versions(v)
    where v->>'resume_id' is distinct from resume::text
       or v#>>'{resume,display_name}' is distinct from '本人'
       or v ? 'snapshot'
  );
  assert (result #>> '{versions,0,version_no}')::int >
         (result #>> '{versions,1,version_no}')::int;

  begin
    perform public.get_workspace_insights(other, current_date, now(), current_date, null, '{}', '{}', '{versions}');
    raise exception '单项重试不得读取其他账户';
  exception when insufficient_privilege then null;
  end;
  reset role;
end
$test$;
