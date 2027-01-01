do $test$
declare
  own uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  resume uuid := gen_random_uuid();
  guest_lease uuid := gen_random_uuid();
  scope uuid;
  room text := 'test-private-room-001';
begin
  insert into auth.users(id) values(own),(guest),(outsider);
  perform set_config('request.jwt.claim.sub',own::text,true);
  insert into public.resume_config(user_id,resume_id,basics) values (own,resume,'{}');
  insert into public.resume_comment_scopes(kind,owner_user_id,resume_id,anchor_document,document_hash,projection_reference_date)
    values('working',own,resume,'{"nodes":[]}',repeat('a',64),current_date) returning id into scope;
  insert into public.resume_comment_collaboration_sessions(session_id,resume_id,scope_id,owner_user_id,protocol_version,expires_at)
    values(room,resume,scope,own,2,now()+interval '1 hour');
  insert into public.resume_comment_collaboration_members(session_id,user_id,role,protocol_version,member_lease_id,expires_at)
    values(room,guest,'editor',2,guest_lease,now()+interval '10 seconds');

  assert to_regclass('private.automerge_peers') is null;
  assert to_regprocedure('public.send_automerge_sync_batch(uuid,jsonb[])') is null;
  assert to_regprocedure('public.send_resume_yjs_packet(uuid,jsonb)') is null;
  perform set_config('p0.topic','collab:'||room,true);

  set local role authenticated;
  insert into realtime.messages(topic,extension) values
    (realtime.topic(),'broadcast'),(realtime.topic(),'presence');
  perform set_config('request.jwt.claim.sub',guest::text,true);
  assert (select count(*) from realtime.messages where topic=realtime.topic())=2;
  insert into realtime.messages(topic,extension) values(realtime.topic(),'broadcast');
  begin
    insert into realtime.messages(topic,extension) values('collab:other','broadcast');
    raise exception '不可跨会话发包';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',outsider::text,true);
  assert not exists(select from realtime.messages where topic=realtime.topic());
  begin
    insert into realtime.messages(topic,extension) values(realtime.topic(),'broadcast');
    raise exception '未加入会话不能写入';
  exception when insufficient_privilege then null; end;
  reset role;
  set local role anon;
  assert not exists(select from realtime.messages where topic=realtime.topic());
  begin
    insert into realtime.messages(topic,extension) values(realtime.topic(),'presence');
    raise exception '匿名用户不能加入';
  exception when insufficient_privilege then null; end;
  reset role;

  update public.resume_comment_scopes set archived_at=now() where id=scope;
  perform set_config('request.jwt.claim.sub',own::text,true);
  set local role authenticated;
  assert not exists(select from realtime.messages where topic=realtime.topic()),'已归档的评论范围不再接入正文同步';
  reset role;
  update public.resume_comment_scopes set archived_at=null where id=scope;
  update public.resume_comment_collaboration_members set role='viewer' where session_id=room and user_id=guest;
  perform set_config('request.jwt.claim.sub',guest::text,true);
  set local role authenticated;
  assert not exists(select from realtime.messages where topic=realtime.topic());
  begin
    insert into realtime.messages(topic,extension) values(realtime.topic(),'broadcast');
    raise exception '只读用户不可编辑';
  exception when insufficient_privilege then null; end;
  reset role;
  update public.resume_comment_collaboration_members set role='editor',revoked_at=now() where session_id=room and user_id=guest;
  set local role authenticated;
  assert not exists(select from realtime.messages where topic=realtime.topic());
  begin
    insert into realtime.messages(topic,extension) values(realtime.topic(),'broadcast');
    raise exception '撤权后不可发送';
  exception when insufficient_privilege then null; end;
  reset role;
  assert public.revoke_resume_comment_collaboration_session_v2(room,resume,own);
  assert (select count(*) from realtime.messages where event='automerge-control'
    and topic=realtime.topic() and payload->>'type'='share-ended'
    and payload->>'sessionId'=room and private)=1, '关闭通知发往同一个私有频道';
  perform set_config('request.jwt.claim.sub',own::text,true);
  set local role authenticated;
  assert not exists(select from realtime.messages where topic=realtime.topic());
  reset role;
end
$test$;
