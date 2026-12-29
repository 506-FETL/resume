do $upgrade$
declare
  old share_upgrade%rowtype;
  frozen public.resume_config_versions%rowtype;
  command jsonb;
  result jsonb;
begin
  select * into strict old from share_upgrade;
  select * into strict frozen from public.resume_config_versions where id=old.frozen_id;
  assert not has_table_privilege('authenticated','private.share_freeze_receipts','select,insert,update,delete');
  assert has_function_privilege('authenticated','public.freeze_share_version_tracked'::regproc,'execute');
  assert not has_function_privilege('anon','public.freeze_share_version_tracked'::regproc,'execute');
  assert not has_function_privilege('authenticated','public.freeze_share_version'::regproc,'execute');
  assert not has_function_privilege('authenticated','public.save_share_settings'::regproc,'execute');
  command := jsonb_build_object(
    'p_resume_id',old.resume_id,'p_operation_id',old.operation_id,'p_token',repeat('8',64),
    'p_version_id',frozen.id,'p_source_version_id',frozen.id,'p_source_version_no',frozen.version_no,
    'p_source_version_label',frozen.version_name,'p_source_version_created_at',frozen.created_at,
    'p_expected_document_revision',frozen.document_revision,'p_from_freeze',true,
    'p_snapshot','{}'::jsonb,'p_template_manifest','{}'::jsonb,'p_display_name','旧简历',
    'p_source_kind','history','p_anchor_document','{"nodes":[]}'::jsonb,
    'p_document_hash',repeat('8',64),'p_projection_reference_date',current_date,
    'p_purpose','application','p_show_phone',false,'p_show_email',true,'p_allow_comments',false
  );
  set local role authenticated;
  begin
    perform public.create_share_once(old.owner_id,command,'fixture');
    raise exception '客户端不能绕过 Edge 直接提交密码摘要';
  exception when insufficient_privilege then null;
  end;
  reset "request.jwt.claim.sub";
  set local role service_role;
  assert auth.uid() is null;
  result := public.create_share_once(old.owner_id,command,'fixture')->'record';
  assert result->>'version_id'=old.frozen_id::text and result->>'is_active'='true';
  result := public.save_share_settings(old.owner_id,old.pending_link,0,'{"password_hash":"fixture"}',old.activation_id);
  assert result->>'is_active'='true' and result->>'has_password'='true';
  reset role;
  assert (select count(*) from public.resume_config_versions where resume_id = old.resume_id and status='frozen')=1;
  assert (select count(*) from public.resume_shares where resume_id = old.resume_id and is_active)=2;
end
$upgrade$;

-- 新库、旧页面同时在线。只能继续按原账号冻结和创建，待设密阶段不能直接启用。
do $legacy$
declare
  own uuid := gen_random_uuid();
  resume uuid := gen_random_uuid();
  op uuid := gen_random_uuid();
  frozen public.resume_config_versions%rowtype;
  link uuid;
  pending jsonb;
begin
  insert into auth.users(id) values (own);
  insert into public.resume_config(user_id,resume_id) values (own,resume);
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  set local role authenticated;
  begin
    perform public.freeze_share_version_tracked(own,resume,op,'旧页面',null,'{}',current_date,null,'投递');
    raise exception '不能跨账号冻结';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',own::text,true);
  select * into strict frozen from public.freeze_share_version_tracked(
    own,resume,op,'旧页面',null,'{}',current_date,null,'投递'
  );
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  begin
    perform public.create_resume_share_release_tracked(
      own,op,null,true,resume,repeat('b',64),frozen.id,'{}','{}','旧页面',
      'history',frozen.id,frozen.version_no,frozen.version_name,frozen.created_at,
      '{"nodes":[]}',repeat('b',64),current_date,frozen.document_revision,
      null,null,'application',true,true,true,true
    );
    raise exception '不能跨账号发布';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',own::text,true);
  link := public.create_resume_share_release_tracked(
    own,op,null,true,resume,repeat('6',64),frozen.id,'{}','{}','旧页面',
    'history',frozen.id,frozen.version_no,frozen.version_name,frozen.created_at,
    '{"nodes":[]}',repeat('6',64),current_date,frozen.document_revision,
    null,null,'application',true,true,true,false
  );
  pending := public.inspect_share_creation(own,resume,null,'freeze',null);
  assert pending->>'shareId'=link::text and (pending->>'passwordPending')::boolean;
  reset role;
  assert (select attempt_count from public.resume_share_owner_rate_limits where user_id=own)=1;
  update public.resume_share_owner_rate_limits set blocked_until=now()+interval '1 minute' where user_id=own;
  set local role authenticated;
  begin
    perform public.create_resume_share_release_tracked(
      own,gen_random_uuid(),null,false,resume,repeat('5',64),frozen.id,'{}','{}','旧页面',
      'history',frozen.id,frozen.version_no,frozen.version_name,frozen.created_at,
      '{"nodes":[]}',repeat('5',64),current_date,frozen.document_revision,
      null,null,'application',true,true,true,true
    );
    raise exception '旧页面不得绕过账户限流';
  exception when sqlstate 'PT429' then null;
  end;
  assert public.inspect_share_creation(own,resume,null,'freeze',null)=pending;
  begin
    perform public.change_share_state(link,0,'enable');
    raise exception '旧待设密链接不得无密码启用';
  exception when sqlstate 'PS401' then null;
  end;
  reset "request.jwt.claim.sub";
  set local role service_role;
  assert (public.save_share_settings(own,link,0,'{"password_hash":"fixture"}',op)->>'is_active')::boolean;
  reset role;
  perform set_config('request.jwt.claim.sub',own::text,true);
  set local role authenticated;
  perform public.acknowledge_share_creation(op,'published',1);
  perform public.acknowledge_share_creation(op,'published',1);
  assert public.inspect_share_creation(own,resume,null,'freeze',null)->>'phase'='none';
  reset role;
end
$legacy$;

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
  reset "request.jwt.claim.sub";
  set local role service_role;
  assert auth.uid() is null;
  result := public.create_share_once(own,jsonb_build_object(
    'p_resume_id',resume,'p_operation_id',gen_random_uuid(),'p_token',repeat('d',64),
    'p_source_kind','current','p_version_id',active,'p_expected_document_revision',1,
    'p_snapshot','{}'::jsonb,'p_template_manifest','{}'::jsonb,'p_display_name','旧停用链接',
    'p_anchor_document','{"nodes":[]}'::jsonb,'p_document_hash',repeat('d',64),
    'p_projection_reference_date',current_date,'p_show_phone',true,'p_show_email',true,'p_allow_comments',true
  ),null)->'record';
  assert auth.uid() is null;
  link := (result->>'id')::uuid;
  rev := (result->>'settings_revision')::bigint;
  reset role;
  assert exists(select 1 from public.resume_share_releases where share_id=link and created_by=own);
  assert exists(select 1 from public.resume_comment_scopes where version_id=active and owner_user_id=own);
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  set local role authenticated;
  begin
    perform public.inspect_share_creation(own,resume,null,'current',null);
    raise exception '不能冒用其他用户读取检查点';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.publish_share_revision(rev,link,active,'{}','{}','越权','current',
      null,null,null,null,'{"nodes":[]}',repeat('d',64),current_date,1);
    raise exception '不能代他人发布';
  exception when sqlstate 'PS409' then null;
  end;
  perform set_config('request.jwt.claim.sub',own::text,true);
  perform public.publish_share_revision(rev,link,active,'{}','{}','作者更新','current',
    null,null,null,null,'{"nodes":[]}',repeat('d',64),current_date,1);
  begin
    perform public.publish_share_revision(rev,link,active,'{}','{}','过时','current',
      null,null,null,null,'{"nodes":[]}',repeat('d',64),current_date,1);
    raise exception '旧修订不得重复发布';
  exception when sqlstate 'PS409' then null;
  end;
  rev := rev + 1;
  -- 用页面实际读取的卡片确认修订号可用，旧卡片不能覆盖已经更新的设置。
  select card into strict result from public.get_share_management_cards('',array[resume],'all',1) card
    where card->>'id' = link::text;
  assert result->'settings_revision' = to_jsonb(rev);
  perform public.change_share_state(link, rev, 'disable');
  select card into strict result from public.get_share_management_cards('',array[resume],'all',1) card
    where card->>'id' = link::text;
  assert result->'settings_revision' = to_jsonb(rev+1) and result->'is_active'='false'::jsonb;
  begin
    perform public.change_share_state(link, rev, 'enable');
    raise exception '旧修订不能重新启用链接';
  exception when sqlstate 'PS409' then null;
  end;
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

reset role;
do $test$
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
    'p_resume_id', resume, 'p_operation_id', op, 'p_token', repeat('7',64),
    'p_freeze', jsonb_build_object('versionName','投递','snapshot','{"private":"secret"}'::jsonb),
    'p_snapshot', '{}'::jsonb, 'p_template_manifest','{}'::jsonb, 'p_display_name','示例',
    'p_source_kind','freeze','p_anchor_document','{"nodes":[]}'::jsonb,
    'p_document_hash',repeat('7',64), 'p_projection_reference_date',current_date,
    'p_purpose','application','p_show_phone',false,'p_show_email',true,'p_allow_comments',false
  );
  assert not has_function_privilege('authenticated','public.create_share_once(uuid,jsonb,text)','execute');
  assert has_function_privilege('authenticated','public.create_resume_share_release_tracked'::regproc,'execute');
  assert not has_function_privilege('anon','public.create_resume_share_release_tracked'::regproc,'execute');
  assert not has_function_privilege('authenticated','public.create_resume_share_release'::regproc,'execute');
  assert not has_function_privilege('authenticated','public.publish_resume_share_release'::regproc,'execute');
  assert not has_function_privilege('authenticated','private.publish_share_revision'::regproc,'execute');
  assert not has_function_privilege('service_role','private.publish_share_revision'::regproc,'execute');
  assert not has_function_privilege('authenticated','private.inspect_share_creation'::regproc,'execute');
  assert not has_function_privilege('anon','public.create_share_once(uuid,jsonb,text)','execute');
  assert not exists (select 1 from pg_proc where oid='public.create_share_once'::regproc
    and pg_get_functiondef(oid) like '%request.jwt%');
  reset "request.jwt.claim.sub";
  set local role service_role;
  assert auth.uid() is null;
  begin
    perform public.create_share_once(gen_random_uuid(),command,'fixture');
    raise exception '不能代他人创建分享';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.create_share_once(own,command,' ');
    raise exception '密码无效必须回滚整个事务';
  exception when invalid_parameter_value then null;
  end;
  reset role;
  assert not exists (select from public.resume_config_versions where resume_id=resume and status='frozen');
  assert not exists (select from public.resume_shares where resume_id=resume);
  reset "request.jwt.claim.sub";
  set local role service_role;
  assert auth.uid() is null;
  result := public.create_share_once(own,command,'fixture')->'record';
  assert auth.uid() is null;
  assert result->>'is_active' = 'true' and result->>'has_password' = 'true';
  assert not (result ? 'password_hash' or result ? 'snapshot');
  assert result#>>'{current_release,source_kind}'='history';
  assert result->>'version_id'=result#>>'{version,id}';
  link := (result->>'id')::uuid;
  rev := (result->>'settings_revision')::bigint;
  result := public.create_share_once(own,command,'fixture')->'checkpoint';
  assert result->>'phase'='published' and result->>'shareId'=link::text;
  result := public.save_share_settings(own,link,rev,'{"label":"已修改","show_phone":true}',null);
  assert result->>'label'='已修改' and result->>'show_phone'='true' and result->>'has_password'='true';
  assert not result ? 'password_hash';
  reset role;
  assert (select count(*)=1 from public.resume_config_versions where resume_id=resume and status='frozen');
  assert (select count(*)=1 from public.resume_shares where resume_id=resume);
  perform set_config('request.jwt.claim.sub',own::text,true);
  set local role authenticated;
  perform public.acknowledge_share_creation(op,'published',rev+1);
  result := public.change_share_state(link,rev+1,'archive');
  assert result->>'archived_at' is not null and result->>'is_active'='false';
end
$test$;

reset role;
reset "request.jwt.claim.sub";
