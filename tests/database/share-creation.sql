-- 跨版本验证。确认通知丢失的旧链接也能保留原操作号，旧客户端不再能分开冻结和建链。
do $upgrade$
declare
  old share_upgrade%rowtype;
begin
  select * into strict old from share_upgrade;
  assert exists (select 1 from public.resume_shares where user_id=old.owner_id
    and creation_operation_id=old.operation_id and version_id=old.frozen_id and has_password);
  assert exists (select 1 from public.resume_shares where user_id=old.owner_id
    and creation_operation_id=old.activation_id and id=old.pending_link and has_password);
  assert to_regclass('private.share_creation_checkpoints') is null;
  assert to_regprocedure('private.require_share_password()') is null;
  assert to_regprocedure('public.change_share_state(uuid,bigint,text,boolean)') is null;
  assert not exists (select from information_schema.columns where table_schema='public'
    and table_name='resume_shares' and column_name='password_pending');
  assert to_regclass('private.share_freeze_receipts') is null;
  assert not exists (
    select 1 from pg_proc where pronamespace in ('public'::regnamespace,'private'::regnamespace)
      and proname in ('create_resume_share_release_tracked','freeze_share_version_tracked',
        'create_resume_share_release','publish_resume_share_release','freeze_share_version',
        'lock_pending_share','inspect_share_creation','acknowledge_share_creation')
  );
  assert not has_function_privilege('anon','public.create_share_once'::regproc,'execute');
  assert not has_function_privilege('authenticated','public.create_share_once'::regproc,'execute');
  assert not has_function_privilege('authenticated','public.save_share_settings'::regproc,'execute');
  assert not has_function_privilege('anon','public.change_share_state'::regproc,'execute');
end
$upgrade$;

do $creation$
declare
  own uuid := gen_random_uuid();
  resume uuid := gen_random_uuid();
  op uuid := gen_random_uuid();
  command jsonb;
  result jsonb;
  link uuid;
  rev bigint;
begin
  insert into auth.users(id) values (own);
  insert into public.resume_config(user_id,resume_id) values (own,resume);
  command := jsonb_build_object(
    'p_resume_id', resume, 'p_operation_id', op, 'p_token', repeat('1a',32),
    'p_freeze', jsonb_build_object('versionName','投递','snapshot','{"private":"secret"}'::jsonb),
    'p_snapshot','{}'::jsonb, 'p_template_manifest','{}'::jsonb, 'p_display_name','示例',
    'p_source_kind','freeze','p_anchor_document','{"nodes":[]}'::jsonb,
    'p_document_hash',repeat('7',64),'p_projection_reference_date',current_date,
    'p_purpose','application','p_show_phone',false,'p_show_email',true,'p_allow_comments',false
  );
  set local role service_role;
  begin
    perform public.create_share_once(gen_random_uuid(),command,'fixture');
    raise exception '不能以其他用户身份访问简历';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.create_share_once(own,command || '{"p_document_hash":"bad"}','fixture');
    raise exception '发布校验失败必须回滚整个事务';
  exception when invalid_parameter_value then null;
  end;
  reset role;
  assert not exists (select from public.resume_config_versions where resume_id=resume and status='frozen');
  assert not exists (select from public.resume_shares where resume_id=resume);

  set local role service_role;
  result := public.create_share_once(own,command,'fixture');
  assert result->>'replayed'='false';
  result := result->'record';
  assert result->>'is_active'='true' and result->>'has_password'='true';
  assert not (result ? 'password_hash' or result ? 'snapshot');
  assert result#>>'{current_release,source_kind}'='history';
  link := (result->>'id')::uuid;
  rev := (result->>'settings_revision')::bigint;
  result := public.save_share_settings(own,link,rev,'{"label":"已修改"}');
  assert result->>'label'='已修改' and result->>'has_password'='true';
  -- 请求超时重试，已经落库的口令和修改过的设置不能被新请求覆盖。
  command := command || jsonb_build_object('p_token',repeat('2b',32));
  result := public.create_share_once(own,command,null);
  assert result->>'replayed'='true' and result#>>'{record,id}'=link::text;
  assert result#>>'{record,label}'='已修改' and result#>>'{record,token}'=repeat('1a',32);
  assert result#>>'{record,has_password}'='true';
  reset role;
  assert (select count(*)=1 from public.resume_config_versions where resume_id=resume and status='frozen');
  assert (select count(*)=1 from public.resume_share_releases where share_id=link);

  set local role service_role;
  command := command || jsonb_build_object(
    'p_operation_id',gen_random_uuid(),'p_source_kind','history',
    'p_version_id',(result#>>'{record,version_id}')::bigint,
    'p_expected_document_revision',1,'p_source_version_label','伪造标题'
  );
  result := public.create_share_once(own,command,null);
  assert result->>'replayed'='false' and result#>>'{record,id}'<>link::text;
  assert result#>>'{record,current_release,source_version_label}'='投递';
  reset role;
  assert (select count(*)=2 from public.resume_shares where resume_id=resume);
  perform set_config('request.jwt.claim.sub',own::text,true);
  set local role authenticated;
  select p.record into strict result from public.publish_share_revision(
    rev+1, link, (result#>>'{record,version_id}')::bigint, '{}','{}','重新发布','history',
    '{"nodes":[]}',repeat('a',64),current_date,1) p;
  assert result->>'id'=link::text and result->>'label'='已修改';
  assert result#>>'{current_release,release_no}'='2';
  assert result#>>'{current_release,source_version_label}'='投递';
  assert result#>>'{current_release,source_version_id}'=result->>'version_id';
  assert result->>'current_release_id'=result#>>'{current_release,id}';
  assert not (result ? 'password_hash' or result ? 'snapshot');
  rev := rev + 1;
  result := public.change_share_state(link,rev+1,'disable');
  assert result->>'is_active'='false';
  assert public.change_share_state(link,rev+2,'enable')->>'is_active'='true';
  result := public.change_share_state(link,rev+3,'archive');
  assert result->>'archived_at' is not null and result->>'is_active'='false';
  reset role;
end
$creation$;
