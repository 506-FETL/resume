do $test$
declare
  own uuid := gen_random_uuid();
  resume uuid := gen_random_uuid();
  active bigint;
  link uuid;
  rev bigint;
  result jsonb;
begin
  insert into auth.users(id) values (own);
  insert into public.resume_config(user_id,resume_id) values (own,resume);
  select current_version_id into active from public.resume_config where resume_id=resume;
  perform set_config('request.jwt.claim.sub', own::text, true);
  link := public.create_resume_share_release(
    resume, repeat('d',64), active, '{}', '{}', '旧停用链接',
    'current', null, null, null, null, '{"nodes":[]}', repeat('d',64),
    current_date, 1, null, null, null, true, true, true, true
  );
  select settings_revision into strict rev from public.resume_shares where id=link;
  set local role authenticated;
  perform public.change_share_state(link, rev, 'disable');
  assert (public.change_share_state(link, rev+1, 'enable')->>'is_active')::boolean;
  perform public.change_share_state(link, rev+2, 'disable');
  result := public.change_share_state(link, rev+3, 'enable', null, true);
  assert result = jsonb_build_object('id',link,'is_active',false,'password_pending',true,'settings_revision',rev+4);
  assert public.change_share_state(link, rev+4, 'enable', null, true) = result;
  begin
    perform public.change_share_state(link, rev+4, 'enable');
    raise exception '另一端不应绕过待设密意图';
  exception when sqlstate 'PS401' then null;
  end;
  reset role;
  update public.resume_shares set password_hash='fixture' where id=link;
  set local role authenticated;
  assert (public.change_share_state(link, rev+5, 'enable')->>'is_active')::boolean;
end
$test$;
