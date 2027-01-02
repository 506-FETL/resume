do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  rev uuid;
  config jsonb := '{"name":"测试","base_url":"https://model.invalid","model":"base","fast_model":""}';
begin
  insert into auth.users(id) values (a),(b);
  perform public.write_ai_connection(a,'save',first_id,null,config,'test-key');
  perform public.write_ai_connection(b,'save',second_id,null,config,'other-key');
  assert not exists (select from vault.secrets where secret in ('test-key','other-key','new-key'));
  assert public.read_ai_connection(a) is null;
  assert public.read_ai_connection(b,first_id) is null;
  rev := (public.read_ai_connection(a,first_id)->>'revision')::uuid;
  begin
    perform public.write_ai_connection(b,'activate',first_id,rev);
    assert false;
  exception when raise_exception then assert sqlerrm = 'connection_changed'; end;
  perform public.write_ai_connection(a,'activate',first_id,rev);
  assert public.read_ai_connection(a)->>'api_key' = 'test-key';
  begin
    perform public.write_ai_connection(a,'save',first_id,rev,config || '{"base_url":"https://other.invalid"}');
    assert false;
  exception when raise_exception then assert sqlerrm = 'key_required'; end;
  begin
    perform public.write_ai_connection(a,'save',first_id,rev,config || '{"name":""}','wrong');
    assert false;
  exception when check_violation then assert public.read_ai_connection(a)->>'api_key' = 'test-key'; end;
  perform public.write_ai_connection(a,'save',first_id,rev,config,'new-key');
  assert public.read_ai_connection(a)->>'api_key' = 'new-key';
  assert (public.read_ai_connection(a)->>'revision')::uuid <> rev;
  rev := (public.read_ai_connection(a)->>'revision')::uuid;
  begin
    perform public.write_ai_connection(a,'delete',first_id,rev);
    assert false;
  exception when raise_exception then assert sqlerrm = 'connection_active'; end;
  perform set_config('request.jwt.claim.sub',a::text,true);
  set local role authenticated;
  assert (select array_agg(id) from public.ai_connections) = array[first_id];
  assert not has_column_privilege('public.ai_connections','secret_id','select');
  assert not has_function_privilege('public.read_ai_connection(uuid,uuid)','execute');
  assert not has_function_privilege('public.write_ai_connection(uuid,text,uuid,uuid,jsonb,text)','execute');
  reset role;
  perform public.write_ai_connection(a,'platform',first_id,rev);
  assert not exists (select from vault.secrets where secret in ('test-key','other-key','new-key'));
  assert public.read_ai_connection(a) is null;
  perform public.write_ai_connection(a,'delete',first_id,rev);
  assert (select count(*) from vault.secrets) = 1;
  delete from auth.users where id = b;
  assert not exists (select from vault.secrets);
end;
$$;
