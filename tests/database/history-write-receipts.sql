do $upgrade$
declare
  old history_upgrade%rowtype;
  result jsonb;
begin
  select * into strict old from history_upgrade;
  assert not has_table_privilege('authenticated','private.retired_version_saves','select,insert,update,delete');
  perform set_config('request.jwt.claim.sub',old.owner_id::text,true);
  set local role authenticated;
  result := public.save_resume_version_once(old.owner_id,old.resume_id,old.operation_id,'manual',old.command);
  assert result->'version'=old.saved->'version' and (result->>'replayed')::boolean;
  begin
    perform public.save_resume_version_once(old.owner_id,old.resume_id,old.operation_id,'manual',
      old.command || '{"version_name":"不同意图"}'::jsonb);
    raise exception '旧操作不能更换保存内容';
  exception when sqlstate 'PS409' then null;
  end;
  reset role;
  assert (select count(*) from private.retired_version_saves) = 1;
  assert (select count(*) from public.resume_config_versions where resume_id = old.resume_id and status='frozen')=1;
end
$upgrade$;

do $permissions$
begin
  assert not has_function_privilege('authenticated', 'public.create_next_resume_version(uuid,text)', 'execute');
  assert not has_function_privilege('authenticated', 'public.freeze_share_version(uuid,uuid,text,uuid,jsonb,date)', 'execute');
  assert has_function_privilege('authenticated', 'public.save_resume_version_once(uuid,uuid,uuid,text,jsonb)', 'execute');
  assert has_function_privilege('authenticated', 'public.freeze_share_version_tracked(uuid,uuid,uuid,text,uuid,jsonb,date,uuid,text)', 'execute');
end
$permissions$;

do $test$
declare
  own uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  resume uuid := gen_random_uuid();
  quick uuid := gen_random_uuid();
  restored uuid := gen_random_uuid();
  active bigint;
  revision timestamptz;
  initial_revision text;
  saved_revision text;
  instant timestamptz;
  payload jsonb;
  projection jsonb := '{
    "basics":{"name":"历史姓名"},"job_intent":{},"application_info":{},"edu_background":{},
    "work_experience":{},"internship_experience":{},"campus_experience":{},"project_experience":{},
    "skill_specialty":{},"honors_certificates":{},"self_evaluation":{},"hobbies":{},
    "type":"default","templateBinding":{"source":"official","templateId":"default","templateVersion":1},
    "order":["basics","self_evaluation"],
    "visibility":{"job_intent":false,"application_info":true,"edu_background":false,
      "work_experience":false,"internship_experience":false,"campus_experience":false,
      "project_experience":false,"skill_specialty":false,"honors_certificates":false,
      "self_evaluation":false,"hobbies":false},
    "theme":{"theme":"default"},"font":{"fontSize":14,"fontFamily":"noto-sans-sc"},
    "spacing":{"sectionSpacing":20,"lineHeight":1.6,"pageMargin":16}
  }';
  document jsonb := jsonb_build_object('heads',jsonb_build_array(repeat('a',64)),
    'metadata','{}'::jsonb,'document_data',encode(decode('856f4a83','hex'),'base64'),'document_version',1);
  result jsonb;
  repeated jsonb;
  target bigint;
  target_no integer;
  previous_restore_rows bigint;
begin
  insert into auth.users(id) values (own),(other);
  perform set_config('request.jwt.claim.sub',own::text,true);
  insert into public.resume_config(user_id,resume_id,basics)
    values (own,resume,'{"name":"恢复前"}');
  -- 本用例最终回滚，显式检查初始化及后续活动版本切换产生的约束。
  set constraints public.validate_resume_current_version immediate;
  select current_version_id,updated_at into active,revision
    from public.resume_config where resume_id = resume;

  if has_function_privilege('anon','public.save_resume_version_once(uuid,uuid,uuid,text,jsonb)','execute')
    or to_regclass('private.resume_version_save_receipts') is not null then
    raise exception '不得匿名保存历史版本或保留旧回执表';
  end if;

  payload := jsonb_build_object('version_name','历史版','snapshot',projection,'tags','[]'::jsonb,
    'projection_reference_date',current_date,'base_updated_at',revision);
  result := public.save_resume_version_once(own,resume,null,'manual',payload);
  target := (result#>>'{version,id}')::bigint;
  target_no := (result#>>'{version,version_no}')::integer;
  instant := (result#>>'{version,updated_at}')::timestamptz;
  repeated := public.save_resume_version_once(own,resume,null,'manual',payload);
  if (result->>'replayed')::boolean is not false or (repeated->>'replayed')::boolean is not true
     or repeated->'version' is distinct from result->'version'
     or (repeated->'version') ? 'snapshot'
     or (select count(*) from public.resume_config_versions where resume_id = resume and status = 'frozen') <> 1
     or (select current_version_id from public.resume_config where resume_id = resume) is distinct from active then
    raise exception '重放重复保存、泄露快照或切换了活动版';
  end if;
  begin
    perform public.save_resume_version_once(other,resume,null,'manual',payload);
    raise exception '不可冒用账号';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_resume_version_once(own,resume,null,'ai_optimize',
      payload || jsonb_build_object('base_updated_at',instant - interval '30 days'));
    raise exception '新操作不能提交过时基线';
  exception when sqlstate 'PS409' then null;
  end;
  perform public.save_resume_version_once(own,resume,null,'ai_optimize',payload);
  if (select count(*) from public.resume_config_versions where resume_id = resume and status = 'frozen') <> 2 then
    raise exception '不同操作允许相同正文';
  end if;

  payload := jsonb_build_object('version_name','快捷版');
  result := public.save_resume_version_once(own,resume,quick,'quick',payload);
  repeated := public.save_resume_version_once(own,resume,quick,'quick',payload);
  if (result#>>'{version,id}')::bigint is distinct from active
     or result#>>'{version,version_name}' is distinct from '快捷版'
     or (repeated->>'active_id')::bigint is distinct from (result->>'active_id')::bigint
     or (select current_version_id from public.resume_config where resume_id = resume)
        is distinct from (result->>'active_id')::bigint
     or (select count(*) from public.resume_config_versions where resume_id = resume and status = 'active') <> 1
     or (select count(*) from public.resume_config_versions where resume_id = resume and status = 'frozen') <> 3 then
    raise exception '快捷保存必须只切换一次活动版';
  end if;

  -- 首次创建的工作稿也来自 autosave，快捷保存会保留该来源。
  select count(*) into previous_restore_rows from public.resume_config_versions
    where resume_id = resume and source_type in ('autosave','restore');
  select updated_at into revision from public.resume_config where resume_id = resume;
  if public.inspect_resume_restore(own,resume,restored,target,target_no,instant,revision,true) then
    raise exception '无回执时不能确认已恢复';
  end if;
  insert into public.resume_comment_scopes(kind,owner_user_id,resume_id,anchor_document,document_hash,projection_reference_date)
    values('working',own,resume,'{"nodes":[]}',repeat('a',64),current_date);
  insert into public.resume_comment_collaboration_sessions(session_id,resume_id,scope_id,owner_user_id,expires_at)
    select 'test-restore-collab-0001',resume,id,own,now()+interval '1 hour' from public.resume_comment_scopes
    where resume_id=resume and kind='working' limit 1;
  -- 以表所有者直插，确保 CHECK 独立于 RPC 和 RLS 生效。
  begin
    insert into public.resume_yjs_states(resume_id,user_id,state,field_hashes)
      values (resume,own,'a'::bytea,'{"field":1}');
    raise exception '表应拒绝无效哈希';
  exception when check_violation then null; end;
  begin
    insert into public.resume_yjs_states(resume_id,user_id,state)
      values (resume,own,repeat('a',2097153)::bytea);
    raise exception '表应拒绝超过 2 MiB 的快照';
  exception when check_violation then null; end;
  set local role authenticated;
  assert not has_table_privilege('authenticated','public.resume_yjs_states','insert');
  assert not has_table_privilege('authenticated','public.resume_yjs_states','update');
  assert not has_table_privilege('authenticated','public.resume_yjs_states','delete');
  initial_revision := public.load_resume_yjs_state(resume)->>'revision';
  saved_revision := public.save_resume_yjs_state(resume, 'AQID', '{}'::jsonb,initial_revision);
  begin
    perform public.save_resume_yjs_state(resume,'BAUG','{}',initial_revision);
    raise exception '同一基线不可覆盖新快照';
  exception when serialization_failure then null; end;
  begin
    perform public.save_resume_yjs_state(resume,'BAUG','{"bad":1}',saved_revision);
    raise exception '无效的字段哈希应被拒绝';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.save_resume_yjs_state(resume,repeat('AAAA',700000),'{}',saved_revision);
    raise exception '超大状态应被拒绝';
  exception when invalid_parameter_value then null; end;
  perform set_config('request.jwt.claim.sub',other::text,true);
  assert public.load_resume_yjs_state(resume) is null;
  assert not exists(select from public.resume_yjs_states where resume_id=resume);
  begin
    perform public.save_resume_yjs_state(resume,'BAUG','{}',saved_revision);
    raise exception '其他账号不可覆盖快照';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',own::text,true);
  begin
    perform public.restore_resume_version(own,resume,restored,target,target_no,instant,revision,
      true,document,null,jsonb_set(projection,'{basics,name}','"被改写"'),repeat('a',64),repeat('b',64));
    raise exception '恢复不能替换冻结正文';
  exception when sqlstate 'PS409' then null; end;
  -- 用现有故障注入器中断正文写入，备份、文档和回执必须一起回滚。
  begin
    perform set_config('p0.fail_on','resume_config',true);
    perform public.restore_resume_version(own,resume,restored,target,target_no,instant,revision,
      true,document,null,projection,repeat('a',64),repeat('b',64));
    raise exception '未触发预期的正文写入异常';
  exception when raise_exception then
    if sqlerrm <> 'P0 resume_config' then raise; end if;
  end;
  assert exists (select from public.resume_yjs_states where resume_id=resume), '恢复失败须保留原协作状态';
  reset role;
  assert exists(select from public.resume_comment_collaboration_sessions where session_id='test-restore-collab-0001' and revoked_at is null),'失败恢复不能撤销他页的租约';
  if exists (select 1 from public.automerge_documents where resume_id = resume)
     or (select count(*) from public.resume_config_versions
       where resume_id = resume and source_type in ('autosave','restore')) <> previous_restore_rows
     or public.inspect_resume_restore(own,resume,restored,target,target_no,instant,revision,true) then
    raise exception '失败的恢复留下了备份、文档或回执';
  end if;

  set local role authenticated;
  result := public.restore_resume_version(own,resume,restored,target,target_no,instant,revision,
    true,document,null,projection,repeat('a',64),repeat('b',64));
  assert not exists (select from public.resume_yjs_states where resume_id=resume), '恢复成功须清除旧协作状态';
  reset role;
  assert exists(select from public.resume_comment_collaboration_sessions where session_id='test-restore-collab-0001' and revoked_at is not null),'恢复须关闭其他页的旧会话';
  set local role authenticated;
  begin
    perform public.save_resume_yjs_state(resume,'BAUG','{}',saved_revision);
    raise exception '恢复前的保存不能复活旧状态';
  exception when serialization_failure then null; end;
  begin
    perform public.save_resume_yjs_state(resume,'BAUG','{}',initial_revision);
    raise exception '恢复前的首次保存不能重建旧状态';
  exception when serialization_failure then null; end;
  reset role;
  if result#>>'{restored,source_type}' is distinct from 'restore'
    or result#>>'{backup,source_type}' is distinct from 'autosave'
    or (select snapshot#>>'{basics,name}' from public.resume_config_versions
       where id = (result#>>'{backup,id}')::bigint) is distinct from '恢复前'
    or (select basics->>'name' from public.resume_config where resume_id = resume) is distinct from '历史姓名' then
    raise exception '恢复后正文或备份不正确';
  end if;
  set local role authenticated;
  assert public.list_history_version_page(resume,'','all',false,false,0)#>>'{pending,0,operation_id}' = restored::text;
  assert public.list_history_version_page(resume,'','all',false,false,1)->'pending' = '[]'::jsonb;
  assert exists (select from public.pending_resume_restores(resume) r
    where r.operation_id=restored and r.still_current and r.version_exists);
  perform set_config('request.jwt.claim.sub',other::text,true);
  assert not exists (select from public.pending_resume_restores(resume));
  assert public.list_history_version_page(resume,'','all',false,false,0)->'pending' = '[]'::jsonb;
  perform public.acknowledge_resume_restores(resume,array[restored]);
  perform set_config('request.jwt.claim.sub',own::text,true);
  reset role;
  update public.resume_config set basics = '{"name":"后续编辑"}' where resume_id = resume;
  delete from public.resume_config_versions where id = target;
  -- 删除被恢复的原版本不会删除这次恢复产生的新记录。
  set local role authenticated;
  assert exists (select from public.pending_resume_restores(resume) r
    where r.operation_id=restored and r.restored_id=(result#>>'{restored,id}')::bigint and r.version_exists);
  perform public.acknowledge_resume_restores(resume,array[restored]);
  assert not exists (select from public.pending_resume_restores(resume));
  assert public.list_history_version_page(resume,'','all',false,false,0)->'pending' = '[]'::jsonb;
  reset role;
  if not public.inspect_resume_restore(own,resume,restored,target,target_no,instant,revision,true) then
    raise exception '已读回执在目标删除后仍应证明原恢复成功';
  end if;
  set local role authenticated;
  perform public.save_resume_yjs_state(resume, 'BAUG', '{}'::jsonb,public.load_resume_yjs_state(resume)->>'revision');
  repeated := public.restore_resume_version(own,resume,restored,target,target_no,instant,revision,
    true,document,null,projection,repeat('a',64),repeat('b',64));
  assert exists (select from public.resume_yjs_states where resume_id=resume), '重放恢复不能删除后续协作状态';
  reset role;
  if (repeated->>'replayed')::boolean is not true
     or (select basics->>'name' from public.resume_config where resume_id = resume) is distinct from '后续编辑'
     or (select count(*) from public.resume_config_versions
       where resume_id = resume and source_type in ('autosave','restore')) <> previous_restore_rows + 2 then
    raise exception '重放恢复重复创建版本或覆盖后续编辑';
  end if;
  begin
    perform public.inspect_resume_restore(own,resume,restored,target,target_no,instant,revision,false);
    raise exception '备份策略变化不得确认原操作';
  exception when sqlstate 'PS409' then null;
  end;
end
$test$;
