-- 与样本读写共用隔离库事务，验证后一起回滚。
do $contracts$
declare
  entry regprocedure;
begin
  foreach entry in array array[
    'public.mark_resume_comment_read(uuid,uuid,text,uuid,bigint)'::regprocedure,
    'public.create_share_once(uuid,jsonb,text)'::regprocedure,
    'public.save_share_settings(uuid,uuid,bigint,jsonb)'::regprocedure,
    'public.save_experience_source(uuid,uuid,jsonb)'::regprocedure,
    'public.tracker_submission_date(jsonb,date,text)'::regprocedure
  ] loop
    assert has_function_privilege('service_role',entry,'execute')
      and not has_function_privilege('authenticated',entry,'execute')
      and not has_function_privilege('anon',entry,'execute'), 'Edge 权限不符 ' || entry;
  end loop;
  foreach entry in array array[
    'public.publish_share_revision(bigint,uuid,bigint,jsonb,jsonb,text,text,bigint,integer,text,timestamptz,jsonb,text,date,bigint)'::regprocedure,
    'public.delete_confirmed_tracker_job(uuid,text,text,timestamptz,bigint,uuid,timestamptz)'::regprocedure,
    'public.change_share_state(uuid,bigint,text,boolean)'::regprocedure,
    'public.send_automerge_sync_batch(uuid,jsonb[])'::regprocedure,
    'public.send_resume_yjs_packet(uuid,jsonb)'::regprocedure,
    'public.save_ai_context_checkpoint(uuid,timestamptz,boolean,integer,bigint,uuid,text,text,integer)'::regprocedure,
    'public.write_tracker_workflow(uuid,bigint,jsonb)'::regprocedure
  ] loop
    assert has_function_privilege('authenticated',entry,'execute')
      and not has_function_privilege('anon',entry,'execute'), '登录用户权限不符 ' || entry;
  end loop;
  assert not exists (
    select from pg_proc where pronamespace='public'::regnamespace and proname in (
      'mark_resume_comment_thread_read_v1','execute_resume_version_comment_write',
      'truncate_ai_messages','get_share_management_page',
      'freeze_share_version','create_resume_share_release','publish_resume_share_release',
      'send_automerge_message','reserve_experience_source','finish_experience_source',
      'begin_ai_conversation_removal','move_tracker_job','record_backend_operation'
    )
  ), '旧写入入口仍可用';
  assert to_regprocedure('public.save_ai_context_checkpoint(uuid,timestamptz,boolean,jsonb,uuid,text,text,integer)') is null;
  assert to_regclass('public.resume_comment_collaboration_member_leases') is null;
  assert to_regclass('private.backend_maintenance_runs') is null;
  assert to_regclass('private.backend_edge_dispatches') is null;
  assert (select array_agg(jobname::text order by jobname) from cron.job where jobname like 'resume-%') = array[
    'resume-backend-ai-reconcile','resume-backend-transient-cleanup',
    'resume-github-stars-refresh','resume-submission-cleanup'
  ], '维护任务清单不符';
  assert to_regprocedure('private.guard_profile_edit()') is null;
  assert to_regprocedure('public.delete_confirmed_tracker_job(uuid,text,text,timestamptz,bigint,timestamptz,uuid,timestamptz)') is null;
  assert pg_get_function_result('public.publish_share_revision'::regproc) like '%record jsonb%';
  assert to_regclass('private.ats_progress_receipts') is null;
  perform private.cleanup_expired_imports();
  perform private.cleanup_expired_data();
end
$contracts$;

-- 房主刷新时，旧页和访客都在线。首包应发给访客，避免在旧页上等待。
do $sync$
declare
  own uuid := auth.uid();
  guest uuid := gen_random_uuid();
  resume uuid;
  scope uuid;
  room text := 'upgrade-private-room';
  host_lease uuid := gen_random_uuid();
  guest_lease uuid := gen_random_uuid();
  guest_box uuid;
  host_box uuid;
begin
  select resume_id into strict resume from public.resume_config where user_id=own;
  insert into auth.users(id) values(guest);
  insert into public.resume_comment_scopes(kind,owner_user_id,resume_id,anchor_document,document_hash,projection_reference_date)
    values('working',own,resume,'{"nodes":[]}',repeat('a',64),current_date) returning id into scope;
  insert into public.resume_comment_collaboration_sessions(session_id,resume_id,scope_id,owner_user_id,host_lease_id,protocol_version,expires_at)
    values(room,resume,scope,own,host_lease,2,now()+interval '1 hour');
  insert into public.resume_comment_collaboration_members(session_id,user_id,role,protocol_version,member_lease_id,expires_at)
    values(room,guest,'editor',2,guest_lease,now()+interval '1 hour');
  set local role authenticated;
  host_box := (public.open_resume_editor_inbox(room,resume,'old',2::smallint,host_lease)->>'inboxId')::uuid;
  perform public.refresh_automerge_peer(host_box);
  perform set_config('request.jwt.claim.sub',guest::text,true);
  guest_box := (public.open_resume_editor_inbox(room,resume,'guest',2::smallint,guest_lease)->>'inboxId')::uuid;
  perform public.refresh_automerge_peer(guest_box);
  perform set_config('request.jwt.claim.sub',own::text,true);
  host_box := (public.open_resume_editor_inbox(room,resume,'new',2::smallint,host_lease)->>'inboxId')::uuid;
  perform public.refresh_automerge_peer(host_box);
  perform public.send_resume_yjs_packet(host_box,'{"kind":"step1","part":"vector"}');
  reset role;
  assert (select topic from realtime.messages where event='yjs-packet' and payload->>'sessionId'=room)
    = 'automerge:inbox:'||guest_box, '重连首包没有发给另一位编辑者';
end
$sync$;
