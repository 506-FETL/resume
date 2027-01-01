do $upgrade$
declare
  old history_upgrade%rowtype;
begin
  select * into strict old from history_upgrade;
  assert to_regclass('private.retired_version_saves') is null;
  perform set_config('request.jwt.claim.sub',old.owner_id::text,true);
  set local role authenticated;
  begin
    perform public.save_resume_version_once(old.owner_id,old.resume_id,old.operation_id,'manual',old.command || jsonb_build_object('base_updated_at','2000-01-01'));
    raise exception '升级前的过期请求不能再次保存';
  exception when sqlstate 'PS409' then null;
  end;
  reset role;
  assert (select count(*) from public.resume_config_versions where resume_id = old.resume_id and status='frozen')=1;
end
$upgrade$;

do $permissions$
begin
  assert not has_function_privilege('anon','public.restore_resume_version(uuid,uuid,bigint,timestamptz,boolean,jsonb,text[],jsonb)','execute');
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
  manual uuid := gen_random_uuid();
  keyword text;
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

  payload := jsonb_build_object('version_name','历史版','snapshot',projection,'content_hash',repeat('c',64),'tags','[]'::jsonb,
    'projection_reference_date',current_date,'base_updated_at',revision);
  result := public.save_resume_version_once(own,resume,manual,'manual',payload);
  target := (result#>>'{version,id}')::bigint;
  instant := (result#>>'{version,updated_at}')::timestamptz;
  repeated := public.save_resume_version_once(own,resume,manual,'manual',payload || '{"description":"重复请求"}');
  if (result->>'replayed')::boolean is not false or (repeated->>'replayed')::boolean is not true
     or repeated->'version' is distinct from result->'version'
     or (repeated->'version') ? 'snapshot'
     or (select count(*) from public.resume_config_versions where resume_id = resume and status = 'frozen') <> 1
     or (select current_version_id from public.resume_config where resume_id = resume) is distinct from active then
    raise exception '重放重复保存、泄露快照或切换了活动版';
  end if;
  begin
    perform public.save_resume_version_once(other,resume,manual,'manual',payload);
    raise exception '不可冒用账号';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.save_resume_version_once(own,resume,gen_random_uuid(),'ai_optimize',
      payload || jsonb_build_object('base_updated_at',instant - interval '30 days'));
    raise exception '新操作不能提交过时基线';
  exception when sqlstate 'PS409' then null;
  end;
  perform public.save_resume_version_once(own,resume,gen_random_uuid(),'ai_optimize',payload);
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
  insert into public.resume_comment_scopes(kind,owner_user_id,resume_id,anchor_document,document_hash,projection_reference_date)
    values('working',own,resume,'{"nodes":[]}',repeat('a',64),current_date);
  insert into public.resume_comment_collaboration_sessions(session_id,resume_id,scope_id,owner_user_id,expires_at)
    select 'test-restore-collab-0001',resume,id,own,now()+interval '1 hour' from public.resume_comment_scopes
    where resume_id=resume and kind='working' limit 1;
  assert to_regclass('public.resume_yjs_states') is null;
  assert to_regclass('private.resume_yjs_resets') is null;
  assert to_regprocedure('public.load_resume_yjs_state(uuid)') is null;
  update public.resume_config_versions set version_name='更名后仍可恢复',
    description='Designer', milestone_name='春招', tags='["作品集","UI"]' where id=target;
  update public.resume_config_versions set milestone_name=' ' where id=active;
  set local role authenticated;
  foreach keyword in array array['更名','designER','春招','作品','ui',''] loop
    result := public.list_history_version_page(resume,keyword,'manual',true,false,0);
    assert result->>'total'='1' and (result#>>'{items,0,id}')::bigint=target,
      '版本筛选漏掉名称、描述、里程碑或标签';
  end loop;
  assert public.list_history_version_page(resume,'','all',true,false,0)->>'total'='1',
    '空白名称不能算作里程碑';
  assert public.list_history_version_page(resume,'春招','ai_optimize',true,false,0)->>'total'='0',
    '版本来源、关键词和里程碑须同时匹配';
  assert public.list_history_version_page(resume,'','all',false,true,0)#>>'{items,0,version_no}'='1',
    '从旧到新按版本号排序';
  begin
    perform public.restore_resume_version(resume,restored,target,revision - interval '1 hour',
      true,document,null,projection);
    raise exception '旧稿恢复不能覆盖后续编辑';
  exception when sqlstate 'PS409' then null; end;
  -- 用现有故障注入器中断正文写入，备份、文档和回执必须一起回滚。
  begin
    perform set_config('p0.fail_on','resume_config',true);
    perform public.restore_resume_version(resume,restored,target,revision,
      true,document,null,projection);
    raise exception '未触发预期的正文写入异常';
  exception when raise_exception then
    if sqlerrm <> 'P0 resume_config' then raise; end if;
  end;
  reset role;
  assert exists(select from public.resume_comment_collaboration_sessions where session_id='test-restore-collab-0001' and revoked_at is null),'失败恢复不能撤销他页的租约';
  if exists (select 1 from public.automerge_documents where resume_id = resume)
     or (select count(*) from public.resume_config_versions
       where resume_id = resume and source_type in ('autosave','restore')) <> previous_restore_rows
     or exists(select from public.resume_config_versions where restore_operation_id=restored) then
    raise exception '失败的恢复留下了备份、文档或回执';
  end if;

  set local role authenticated;
  result := public.restore_resume_version(resume,restored,target,revision,
    true,document,null,projection);
  reset role;
  assert exists(select from public.resume_comment_collaboration_sessions where session_id='test-restore-collab-0001' and revoked_at is not null),'恢复须关闭其他页的旧会话';
  assert result#>>'{restored,description}' like '%更名后仍可恢复%';
  if result#>>'{restored,source_type}' is distinct from 'restore'
    or result#>>'{backup,source_type}' is distinct from 'autosave'
    or (select snapshot#>>'{basics,name}' from public.resume_config_versions
       where id = (result#>>'{backup,id}')::bigint) is distinct from '恢复前'
    or (select basics->>'name' from public.resume_config where resume_id = resume) is distinct from '历史姓名' then
    raise exception '恢复后正文或备份不正确';
  end if;
  set local role authenticated;
  assert not public.list_history_version_page(resume,'','all',false,false,0) ? 'pending';
  assert exists (select from public.resume_config_versions where resume_id=resume and restore_operation_id=restored);
  assert to_regclass('private.resume_restore_receipts') is null;
  reset role;
  update public.resume_config set basics = '{"name":"后续编辑"}' where resume_id = resume;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',other::text,true);
  begin
    perform public.delete_history_version(target);
    raise exception '不能删除别人的版本';
  exception when no_data_found then null; end;
  perform set_config('request.jwt.claim.sub',own::text,true);
  begin
    perform public.delete_history_version((select current_version_id from public.resume_config where resume_id=resume));
    raise exception '不能删除活动版本';
  exception when no_data_found then null; end;
  assert public.delete_history_version(target)=target;
  assert not exists(select from public.resume_config_versions where id=target);
  reset role;
  insert into public.resume_comment_collaboration_sessions(session_id,resume_id,scope_id,owner_user_id,expires_at)
    select 'test-restore-collab-0002',resume,id,own,now()+interval '1 hour' from public.resume_comment_scopes
    where resume_id=resume and kind='working' limit 1;
  set local role authenticated;
  repeated := public.restore_resume_version(resume,restored,target,revision,
    true,document,null,projection);
  reset role;
  assert exists(select from public.resume_comment_collaboration_sessions where session_id='test-restore-collab-0002'
    and revoked_at is null),'重放恢复不能关闭新开的协作';
  if (repeated->>'replayed')::boolean is not true
     or (select basics->>'name' from public.resume_config where resume_id = resume) is distinct from '后续编辑'
     or (select count(*) from public.resume_config_versions
       where resume_id = resume and source_type in ('autosave','restore')) <> previous_restore_rows + 2 then
    raise exception '重放恢复重复创建版本或覆盖后续编辑';
  end if;
end
$test$;
