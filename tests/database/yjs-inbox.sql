do $test$
declare
  own uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  resume uuid := gen_random_uuid();
  host_lease uuid := gen_random_uuid();
  guest_lease uuid := gen_random_uuid();
  scope uuid;
  room text := 'test-private-room-001';
  host_box uuid;
  reloaded_box uuid;
  guest_box uuid;
  second_box uuid;
  packet jsonb := '{"kind":"update","part":"test"}';
begin
  insert into auth.users(id) values(own),(guest),(outsider);
  perform set_config('request.jwt.claim.sub',own::text,true);
  insert into public.resume_config(user_id,resume_id,basics) values (own,resume,'{}');
  insert into public.resume_comment_scopes(kind,owner_user_id,resume_id,anchor_document,document_hash,projection_reference_date)
    values('working',own,resume,'{"nodes":[]}',repeat('a',64),current_date) returning id into scope;
  insert into public.resume_comment_collaboration_sessions(session_id,resume_id,scope_id,owner_user_id,host_lease_id,protocol_version,expires_at)
    values(room,resume,scope,own,host_lease,2,now()+interval '1 hour');
  insert into public.resume_comment_collaboration_members(session_id,user_id,role,protocol_version,member_lease_id,expires_at)
    values(room,guest,'editor',2,guest_lease,now()+interval '1 hour');
  assert pg_get_functiondef('private.assert_automerge_peer(uuid)'::regprocedure)
    not ilike '%for update%', '发包鉴权不得排他锁住房间或成员';

  assert to_regprocedure('public.send_automerge_message(uuid,text,jsonb)') is null,
    '浏览器不能自行发送关闭通知';
  assert to_regprocedure('public.open_automerge_peer(text,uuid,text,smallint,uuid,jsonb)') is null,
    '旧标签页不能打开公开 Yjs 会话的前置收件箱';
  assert not has_function_privilege('anon','public.send_resume_yjs_packet(uuid,jsonb)','execute');
  set local role authenticated;
  host_box := (public.open_resume_editor_inbox(room,resume,'h',2::smallint,host_lease)->>'inboxId')::uuid;
  perform public.refresh_automerge_peer(host_box);
  perform set_config('request.jwt.claim.sub',guest::text,true);
  guest_box := (public.open_resume_editor_inbox(room,resume,'g',2::smallint,guest_lease)->>'inboxId')::uuid;
  perform public.refresh_automerge_peer(guest_box);
  second_box := (public.open_resume_editor_inbox(room,resume,'other-tab',2::smallint,guest_lease,'{"role":"host"}')->>'inboxId')::uuid;
  perform public.refresh_automerge_peer(second_box);
  perform public.send_resume_yjs_packet(guest_box,'{"kind":"step1","part":"vector"}');
  reset role;
  assert (select count(*) from realtime.messages)=1, '首次同步不向所有成员广播';
  assert (select topic from realtime.messages)='automerge:inbox:'||host_box, '伪造的房主身份不能改变收件人';
  delete from realtime.messages;
  -- 房主仍持有租约但无响应，下一次握手仅向另一名可编辑成员发送。
  set local role authenticated;
  perform public.send_resume_yjs_packet(guest_box,'{"kind":"step1","part":"vector","retry":true}');
  reset role;
  assert (select count(*) from realtime.messages)=1;
  assert (select topic from realtime.messages)='automerge:inbox:'||second_box, '重试不能继续发给无响应的房主';
  delete from realtime.messages;
  update private.automerge_peers set expires_at=clock_timestamp()+interval '1 second' where inbox_id=guest_box;
  perform set_config('request.jwt.claim.sub',own::text,true);
  set local role authenticated;
  perform public.send_resume_yjs_packet(host_box,'{"kind":"step1","part":"vector"}');
  reset role;
  assert (select topic from realtime.messages)='automerge:inbox:'||second_box, '优先选择最近有心跳的可编辑成员';
  delete from realtime.messages;
  -- 刷新时旧房主收件箱还没过期。第一次同步就应该发给仍在编辑的访客。
  set local role authenticated;
  reloaded_box := (public.open_resume_editor_inbox(room,resume,'reloaded',2::smallint,host_lease)->>'inboxId')::uuid;
  perform public.refresh_automerge_peer(reloaded_box);
  perform public.send_resume_yjs_packet(reloaded_box,'{"kind":"step1","part":"vector"}');
  reset role;
  assert (select topic from realtime.messages)='automerge:inbox:'||second_box, '房主刷新时不要等自己的旧页面应答';
  delete from private.automerge_peers where inbox_id=reloaded_box;
  delete from realtime.messages;
  update private.automerge_peers set expires_at=clock_timestamp()+interval '45 seconds' where inbox_id=guest_box;
  perform set_config('request.jwt.claim.sub',guest::text,true);
  set local role authenticated;
  perform public.send_resume_yjs_packet(guest_box,'{"kind":"step1","part":"vector"}');
  reset role;
  update public.resume_comment_collaboration_members set role='viewer' where session_id=room and user_id=guest;
  set local role authenticated;
  begin
    perform public.send_resume_yjs_packet(guest_box,packet);
    raise exception '只读用户不可写入';
  exception when insufficient_privilege then null; end;
  begin
    perform public.send_automerge_sync_batch(guest_box,array['{"message":"AQ==","targetId":"h"}'::jsonb]);
    raise exception '只读用户不可通过 Automerge 回写';
  exception when insufficient_privilege then null; end;
  reset role;
  update public.resume_comment_collaboration_members set role='editor' where session_id=room and user_id=guest;
  set local role authenticated;
  perform set_config('p0.topic','automerge:inbox:'||host_box,true);
  assert not exists(select from realtime.messages);
  perform set_config('request.jwt.claim.sub',own::text,true);
  assert (select count(*) from realtime.messages where event='yjs-packet' and private)=1;
  perform set_config('p0.topic','yjs:resume:test',true);
  begin
    insert into realtime.messages(topic,extension) values('yjs:resume:test','broadcast');
    raise exception '不可在公开旧房间直写';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',outsider::text,true);
  begin
    perform public.send_resume_yjs_packet(guest_box,packet);
    raise exception '不可冒用他人收件箱';
  exception when insufficient_privilege then null; end;
  reset role;
  update public.resume_comment_collaboration_members set revoked_at=now() where session_id=room and user_id=guest;
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',guest::text,true);
  begin
    perform public.send_resume_yjs_packet(guest_box,packet);
    raise exception '撤权后不可继续发送';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',own::text,true);
  perform public.send_resume_yjs_packet(host_box,packet);
  reset role;
  assert (select count(*) from realtime.messages)=1, '不得向已撤权的旧收件箱广播';
  delete from realtime.messages;
  update public.resume_comment_collaboration_members set revoked_at=null where session_id=room and user_id=guest;
  perform set_config('request.jwt.claim.sub',guest::text,true);
  set local role authenticated;
  guest_box := (public.open_resume_editor_inbox(room,resume,'g',2::smallint,guest_lease)->>'inboxId')::uuid;
  perform public.refresh_automerge_peer(guest_box);
  perform public.send_automerge_sync_batch(guest_box,array[
    '{"message":"AQ==","targetId":"h","documentId":"d"}'::jsonb,
    '{"message":"Ag==","targetId":"h","documentId":"d"}'::jsonb
  ]);
  reset role;
  assert (select count(*) from realtime.messages where event='automerge-sync'
    and topic='automerge:inbox:'||host_box and payload->>'senderId'='g')=2, '同批正文只送达目标成员';
  assert public.revoke_resume_comment_collaboration_session_v2(room,resume,own,host_lease,2::smallint);
  assert (select count(*) from realtime.messages where event='automerge-control'
    and topic='automerge:inbox:'||guest_box and payload->>'type'='share-ended'
    and payload->>'sessionId'=room and private)=1, '关闭通知应在注销收件箱前发出';
  assert not exists(select from private.automerge_peers where session_id=room);
end
$test$;
