-- 与样本读写共用隔离库事务，验证后一起回滚。
do $contracts$
declare
  entry regprocedure;
begin
  foreach entry in array array[
    'public.resume_comment_context(text,text,uuid,uuid,uuid,bigint,uuid,uuid,text,text,uuid,text,uuid)'::regprocedure,
    'public.sync_live_resume_share_document(uuid,timestamptz,uuid,bigint,uuid,jsonb,jsonb,text,integer,date,jsonb)'::regprocedure,
    'public.create_resume_comment_anonymous_identity_v2(uuid,bigint,uuid,text)'::regprocedure,
    'public.revoke_resume_comment_collaboration_session_v2(text,uuid,uuid)'::regprocedure,
    'public.claim_resume_comment_collaboration_session_v2(text,uuid,uuid,uuid,text,timestamptz)'::regprocedure,
    'public.claim_resume_comment_collaboration_member_v2(text,uuid,uuid,uuid)'::regprocedure,
    'public.release_resume_comment_collaboration_member_v2(text,uuid,uuid,uuid)'::regprocedure,
    'public.next_resume_comment_event_seq(uuid)'::regprocedure,
    'public.begin_delete_experience_source(uuid,uuid,uuid,uuid)'::regprocedure,
    'public.mark_resume_comment_read(uuid,uuid,text,uuid,bigint)'::regprocedure,
    'public.create_share_once(uuid,jsonb,text)'::regprocedure,
    'public.save_share_settings(uuid,uuid,bigint,jsonb)'::regprocedure,
    'public.save_experience_source(uuid,uuid,jsonb)'::regprocedure,
    'public.delete_tracker_jobs(uuid,uuid[])'::regprocedure,
    'public.save_job_submission_material(uuid,uuid,uuid,jsonb,jsonb,boolean,text)'::regprocedure,
    'public.update_job_submission_details(uuid,uuid,jsonb,text)'::regprocedure,
    'public.read_ai_connection(uuid,uuid)'::regprocedure,
    'public.write_ai_connection(uuid,text,uuid,uuid,jsonb,text)'::regprocedure,
    'public.reserve_recognition(text,uuid,text,smallint,integer,integer)'::regprocedure,
    'public.tracker_submission_date(jsonb,date,text)'::regprocedure
  ] loop
    assert has_function_privilege('service_role',entry,'execute')
      and not has_function_privilege('authenticated',entry,'execute')
      and not has_function_privilege('anon',entry,'execute'), 'Edge 权限不符 ' || entry;
  end loop;
  foreach entry in array array[
    'public.publish_share_revision(bigint,uuid,bigint,jsonb,jsonb,text,text,jsonb,text,date,bigint)'::regprocedure,
    'public.delete_history_version(bigint)'::regprocedure,
    'public.set_ats_suggestions(bigint,uuid,jsonb)'::regprocedure,
    'public.write_ai_message(uuid,uuid,text,jsonb,uuid,uuid,uuid,text)'::regprocedure,
    'private.can_join_collaboration(text)'::regprocedure,
    'public.list_experience_sources(text,text,integer)'::regprocedure,
    'public.change_share_state(uuid,bigint,text)'::regprocedure,
    'public.restore_resume_version(uuid,uuid,bigint,timestamptz,boolean,jsonb,text[],jsonb)'::regprocedure,
    'public.prepare_resume_deletion(uuid[])'::regprocedure,
    'public.delete_confirmed_resumes(uuid[])'::regprocedure,
    'public.create_tracker_process(jsonb)'::regprocedure,
    'public.get_tracker_job_page(boolean,boolean,integer,text,timestamptz,uuid,jsonb)'::regprocedure,
    'public.update_tracker_company_policy(uuid,text,text)'::regprocedure,
    'public.write_tracker_workflow(uuid,bigint,jsonb)'::regprocedure
  ] loop
    assert has_function_privilege('authenticated',entry,'execute')
      and not has_function_privilege('anon',entry,'execute'), '登录用户权限不符 ' || entry;
  end loop;
  assert not exists (
    select from pg_proc where pronamespace='public'::regnamespace and proname in (
      'save_job_submission','update_tracker_company_logo','get_dashboard_ats_assessments','get_share_management_counts',
      'ensure_resume_working_comment_scope','ensure_resume_history_comment_scope','ensure_resume_share_release_comment_scope',
      'sync_resume_working_comment_document','delete_resume_history_version_with_comments','append_resume_comment_event',
      'open_resume_editor_inbox','refresh_automerge_peer','send_automerge_sync_batch','send_resume_yjs_packet',
      'resolve_job_submission','pending_deleted_submission_files','begin_delete_archived_source',
      'claim_resume_comment_request','sync_resume_version_comment_document_v3','resolve_resume_comment_access_v2',
      'consume_resume_comment_rate_limit_bucket','get_resume_comment_thread_counts',
      'mark_resume_comment_thread_read_v1','execute_resume_version_comment_write',
      'truncate_ai_messages','get_share_management_page',
      'freeze_share_version','create_resume_share_release','publish_resume_share_release',
      'send_automerge_message','reserve_experience_source','finish_experience_source',
      'begin_ai_conversation_removal','move_tracker_job','record_backend_operation','mark_ai_request_delivery_started',
      'delete_confirmed_tracker_job','delete_confirmed_history_version','prepare_history_version_deletion',
      'write_tracker_fields','reassign_tracker_process','pending_resume_restores','acknowledge_resume_restores',
      'edit_resume_library_metadata','edit_resume_version_metadata','transition_resume_variant',
      'load_resume_yjs_state','save_resume_yjs_state','renew_resume_comment_collaboration_member_v2',
      'save_ai_context_checkpoint','finish_ai_reply','edit_assistant_message','rename_ai_conversation',
      'reserve_resume_import','reserve_job_profile','claim_experience_model_file'
    )
  ), '旧写入入口仍可用';
  assert to_regclass('public.dashboard_job_summaries') is null;
  assert to_regclass('public.resume_comment_collaboration_member_leases') is null;
  assert to_regclass('private.backend_maintenance_runs') is null;
  assert to_regprocedure('public.update_tracker_company_policy(uuid,text)') is null;
  assert to_regclass('private.backend_edge_dispatches') is null;
  assert to_regclass('private.resume_restore_receipts') is null;
  assert to_regclass('private.resume_yjs_resets') is null;
  assert to_regclass('public.resume_yjs_states') is null;
  assert to_regclass('private.automerge_peers') is null;
  assert to_regclass('public.resume_comment_requests') is null;
  assert to_regprocedure('private.share_management_page_keys(text,uuid[],text,integer)') is null;
  assert to_regclass('public.experience_source_operations') is null;
  assert to_regclass('private.deleted_submission_files') is null;
  assert to_regclass('private.retired_submission_corrections') is null;
  assert to_regclass('public.ai_context_checkpoints') is null;
  assert to_regclass('private.resume_rate_limits') is not null;
  assert has_column_privilege('authenticated','public.company','resume_id','update')
    and has_column_privilege('authenticated','public.resume_config','display_name','update')
    and has_column_privilege('authenticated','public.resume_config_versions','version_name','update')
    and has_column_privilege('authenticated','public.company','position','update')
    and has_column_privilege('authenticated','public.ai_conversations','title','update')
    and has_column_privilege('authenticated','public.ai_messages','parts','update'),
    '普通编辑权限不完整';
  assert to_regclass('public.github_stars') is null;
  assert to_regprocedure('public.get_app_github_stars()') is null;
  assert to_regprocedure('private.refresh_github_stars()') is null;
  assert (select array_agg(jobname::text order by jobname) from cron.job where jobname like 'resume-%') = array[
    'resume-backend-ai-reconcile','resume-backend-transient-cleanup'
  ], '维护任务清单不符';
  assert to_regprocedure('private.guard_profile_edit()') is null;
  assert pg_get_function_result('public.publish_share_revision'::regproc) like '%record jsonb%';
  if to_regclass('private.ats_progress_receipts') is not null then
    assert not has_function_privilege('authenticated','public.apply_ats_suggestions(bigint,uuid,jsonb)','execute');
  end if;
  perform private.cleanup_expired_imports();
  perform private.cleanup_expired_data();
end
$contracts$;

-- 正文、光标和在线成员使用同一私有频道，未加入或已撤权就无法连接。
-- 在隔离的 Supabase 库中核对真实 Vault 密文、读权和密钥清理。
do $ai$
declare
  own uuid := auth.uid();
  item uuid := gen_random_uuid();
  secret_ref uuid;
  sample text := gen_random_uuid()::text;
  rev uuid;
begin
  perform public.write_ai_connection(own,'save',item,null,
    '{"name":"test","base_url":"https://model.invalid","model":"test","fast_model":""}',sample);
  select secret_id, revision into strict secret_ref, rev from public.ai_connections where id=item;
  assert exists(select from vault.secrets where id=secret_ref and secret<>sample), 'Vault 未保存密文';
  assert public.read_ai_connection(own,item)->>'api_key'=sample, '服务端读回失败';
  assert not has_column_privilege('authenticated','public.ai_connections','secret_id','select');
  assert not has_table_privilege('authenticated','vault.decrypted_secrets','select');
  perform public.write_ai_connection(own,'delete',item,rev);
  assert not exists(select from vault.secrets where id=secret_ref), '密钥未同步清理';
end
$ai$;

do $sync$
declare
  own uuid := auth.uid();
  guest uuid := gen_random_uuid();
  resume uuid;
  scope uuid;
  room text := 'upgrade-private-room';
begin
  select resume_id into strict resume from public.resume_config where user_id=own and parent_resume_id is null;
  insert into auth.users(id) values(guest);
  insert into public.resume_comment_scopes(kind,owner_user_id,resume_id,anchor_document,document_hash,projection_reference_date)
    values('working',own,resume,'{"nodes":[]}',repeat('a',64),current_date) returning id into scope;
  insert into public.resume_comment_collaboration_sessions(session_id,resume_id,scope_id,owner_user_id,protocol_version,expires_at)
    values(room,resume,scope,own,2,now()+interval '1 hour');
  set local role authenticated;
  assert private.can_join_collaboration('collab:'||room) and not private.can_join_collaboration('collab:other');
  perform set_config('request.jwt.claim.sub',guest::text,true);
  assert not private.can_join_collaboration('collab:'||room);
  reset role;
  insert into public.resume_comment_collaboration_members(session_id,user_id,role,protocol_version,member_lease_id,expires_at)
    values(room,guest,'editor',2,gen_random_uuid(),now()+interval '1 hour');
  set local role authenticated;
  assert private.can_join_collaboration('collab:'||room);
  reset role;
  update public.resume_comment_collaboration_sessions set revoked_at=now() where session_id=room;
  assert not private.can_join_collaboration('collab:'||room);
  assert exists(select from realtime.messages where topic='collab:'||room and private
    and event='automerge-control' and payload->>'type'='share-ended'), '协作结束时未通知同伴';
end
$sync$;
