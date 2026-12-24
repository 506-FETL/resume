begin;

-- 确认和实际清理之间不能用新读到的版本替换原选择。
-- 文件跨存储清理期间保留标记，重试不再重新选择一批待删除内容。
alter table public.ai_conversations add column removal_stamp text, add column metadata_revision integer not null default 0;

revoke insert, update, delete, truncate on public.ai_conversations from public, anon, authenticated;
grant insert (id, user_id, title)
  on public.ai_conversations to authenticated;

create function private.ai_removal_preview(p_owner uuid, p_id uuid)
returns jsonb language sql stable security invoker set search_path = '' set timezone = 'UTC' as $$
  select jsonb_build_object(
    'id', c.id, 'userId', c.user_id, 'title', c.title, 'updatedAt', c.updated_at,
    'metadataRevision', c.metadata_revision, 'cloudResumeId', c.resume_id,
    'removing', c.removal_stamp is not null, 'messageCount', m.n, 'attachmentCount', a.n,
    'stamp', coalesce(c.removal_stamp, encode(sha256(convert_to(jsonb_build_array(
      c.id, c.user_id, c.created_at, c.metadata_revision, c.title, c.updated_at, c.resume_id, m.items, a.items, r.items
    )::text, 'UTF8')), 'hex'))
  )
  from public.ai_conversations c
  cross join lateral (
    select count(*) as n, jsonb_agg(jsonb_build_array(id, revision) order by id) as items
    from public.ai_messages where conversation_id = c.id and user_id = c.user_id
  ) m
  cross join lateral (
    select count(*) as n,
      jsonb_agg(jsonb_build_array(id, current_version_id, updated_at, status) order by id) as items
    from public.experience_sources where conversation_id = c.id and owner_id = c.user_id
  ) a
  cross join lateral (
    select jsonb_agg(jsonb_build_array(source_id, version_id) order by source_id) as items
    from public.experience_source_relations where conversation_id = c.id and owner_id = c.user_id
  ) r
  where c.id = p_id and c.user_id = p_owner;
$$;

create function public.inspect_ai_conversation_removal(p_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.ai_removal_preview(auth.uid(), p_id);
$$;

create function public.begin_ai_conversation_removal(p_owner uuid, p_id uuid, p_stamp text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare prior text;
begin
  -- 与档案预留、完成、删除统一锁顺序。会话保护后续追加，行锁保护已开始的编辑。
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 4141));
  select removal_stamp into prior from public.ai_conversations
    where id = p_id and user_id = p_owner for update;

  if not found then return false; end if;
  if prior is not null then
    if prior is distinct from p_stamp then raise exception 'conversation_changed'; end if;
    return true;
  end if;

  perform 1 from public.ai_messages
    where conversation_id = p_id and user_id = p_owner order by created_at, id for update;
  perform 1 from public.experience_sources
    where conversation_id = p_id and owner_id = p_owner order by id for update;

  if p_stamp is null or private.ai_removal_preview(p_owner, p_id) ->> 'stamp' is distinct from p_stamp then
    raise exception 'conversation_changed';
  end if;
  if exists (
    select 1 from public.experience_source_operations op
    join public.experience_sources s on s.id = op.source_id and s.owner_id = op.owner_id
    where s.owner_id = p_owner and s.conversation_id = p_id and op.status = 'pending'
      and op.updated_at > now() - interval '5 minutes'
  ) then raise exception 'upload_in_progress'; end if;

  update public.ai_conversations set removal_stamp = p_stamp
    where id = p_id and user_id = p_owner;
  update public.experience_sources set status = 'deleting', updated_at = clock_timestamp()
    where conversation_id = p_id and owner_id = p_owner;
  return true;
end;
$$;

-- 删会话时保留账户注销的外键级联。旧服务不能跳过确认直接删除会话。
create function private.guard_ai_conversation_removal()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.removal_stamp is null and pg_trigger_depth() = 1 then
      raise exception 'conversation_changed' using errcode = 'PS409';
    end if;
    return old;
  end if;

  if old.removal_stamp is not null then
    raise exception 'conversation_changed' using errcode = 'PS409';
  end if;
  new.metadata_revision := old.metadata_revision + 1;
  return new;
end;
$$;

create trigger guard_ai_conversation_removal
before update or delete on public.ai_conversations
for each row execute function private.guard_ai_conversation_removal();

create function private.guard_ai_conversation_child()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare removing boolean;
begin
  if tg_op = 'DELETE' then
    -- 会话和资料删除时由外键级联，保留原清理路径。
    if pg_trigger_depth() = 1 and exists (
      select 1 from public.ai_conversations where id = old.conversation_id and removal_stamp is not null
    ) then raise exception 'conversation_changed' using errcode = 'PS409'; end if;
    return old;
  end if;
  if new.conversation_id is null then return new; end if;
  select removal_stamp is not null into removing from public.ai_conversations
    where id = new.conversation_id;
  if not found then raise exception 'target_not_found' using errcode = 'PS409'; end if;

  if tg_table_name = 'experience_sources' then
    -- 会话附件只允许随已确认的整会话删除，包括清理失败后的重试。
    if removing = (new.status in ('deleting', 'delete-failed')) then return new; end if;
  elsif not removing then
    return new;
  end if;
  raise exception 'conversation_changed' using errcode = 'PS409';
end;
$$;

create trigger guard_ai_message_write before insert or update on public.ai_messages
for each row execute function private.guard_ai_conversation_child();
create trigger guard_ai_attachment_write before insert or update on public.experience_sources
for each row execute function private.guard_ai_conversation_child();
create trigger guard_ai_relation_write before insert or update or delete on public.experience_source_relations
for each row execute function private.guard_ai_conversation_child();

revoke all on function private.ai_removal_preview(uuid,uuid),
  public.inspect_ai_conversation_removal(uuid), public.begin_ai_conversation_removal(uuid,uuid,text)
  from public, anon, authenticated;
grant execute on function public.inspect_ai_conversation_removal(uuid) to authenticated;
grant execute on function public.begin_ai_conversation_removal(uuid,uuid,text) to service_role;

-- 显式改名校验打开时的原名。自动标题只影响最新回复，不能改掉手动标题。
create function public.rename_ai_conversation(p_id uuid, p_expected text, p_title text)
returns public.ai_conversations language plpgsql security definer set search_path = '' as $$
declare saved public.ai_conversations%rowtype;
begin
  if nullif(btrim(p_title), '') is null then raise exception 'invalid_title' using errcode = '22023'; end if;
  select * into saved from public.ai_conversations
    where id = p_id and user_id = auth.uid() and removal_stamp is null for update;
  if not found then raise exception 'conversation_changed' using errcode = 'PS409'; end if;
  if saved.title = p_title then return saved; end if;
  if saved.title is distinct from p_expected then raise exception 'title_changed' using errcode = 'PS409'; end if;
  update public.ai_conversations set title = p_title, updated_at = clock_timestamp()
    where id = p_id returning * into strict saved;
  return saved;
end;
$$;

create function public.finish_ai_reply(p_id uuid, p_reply_id uuid, p_title text)
returns public.ai_conversations language plpgsql security definer set search_path = '' as $$
declare saved public.ai_conversations%rowtype; latest_id uuid; latest_role text;
begin
  select * into saved from public.ai_conversations
    where id = p_id and user_id = auth.uid() and removal_stamp is null for update;
  if not found then raise exception 'conversation_changed' using errcode = 'PS409'; end if;
  select id, role into latest_id, latest_role from public.ai_messages
    where conversation_id = p_id and user_id = auth.uid() order by created_at desc, id desc limit 1;
  if latest_id is distinct from p_reply_id or latest_role is distinct from 'assistant' then return saved; end if;

  update public.ai_conversations set
    title = case when title = '新对话' and nullif(btrim(p_title), '') is not null then p_title else title end,
    updated_at = clock_timestamp()
    where id = p_id returning * into strict saved;
  return saved;
end;
$$;

-- 仅当绑定本身没有变化才切换。浏览简历不修改会话排序时间。
create function public.bind_ai_conversation_resume(p_id uuid, p_expected uuid, p_next uuid)
returns public.ai_conversations language plpgsql security definer set search_path = '' as $$
declare saved public.ai_conversations%rowtype;
begin
  select * into saved from public.ai_conversations
    where id = p_id and user_id = auth.uid() and removal_stamp is null for update;
  if not found or not private.current_user_owns_resume(p_next) then
    raise exception 'conversation_changed' using errcode = 'PS409';
  end if;
  if saved.resume_id = p_next then return saved; end if;
  if saved.resume_id is distinct from p_expected then raise exception 'binding_changed' using errcode = 'PS409'; end if;
  update public.ai_conversations set resume_id = p_next where id = p_id returning * into strict saved;
  return saved;
end;
$$;

revoke all on function public.rename_ai_conversation(uuid,text,text), public.finish_ai_reply(uuid,uuid,text),
  public.bind_ai_conversation_resume(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.rename_ai_conversation(uuid,text,text), public.finish_ai_reply(uuid,uuid,text),
  public.bind_ai_conversation_resume(uuid,uuid,uuid) to authenticated;

-- 摘要只可在已确认的前一摘要上追加，或从头整理。核对整理期间的每条消息。
revoke insert, update, delete, truncate on public.ai_context_checkpoints from public, anon, authenticated;
create function public.save_ai_context_checkpoint(
  p_id uuid, p_expected timestamptz, p_extend boolean, p_messages jsonb,
  p_boundary_id uuid, p_summary text, p_fingerprint text, p_tokens integer
) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  prior public.ai_context_checkpoints%rowtype;
  boundary_time timestamptz;
  actual jsonb;
  observed timestamptz;
  saved_at timestamptz;
begin
  perform 1 from public.ai_conversations
    where id = p_id and user_id = auth.uid() and removal_stamp is null for update;
  if not found then raise exception 'conversation_changed' using errcode = 'PS409'; end if;

  select * into prior from public.ai_context_checkpoints where conversation_id = p_id and user_id = auth.uid();
  if p_extend is null or prior.updated_at is distinct from p_expected or
     (p_extend and (prior.updated_at is null or prior.source_fingerprint is distinct from p_fingerprint)) then
    raise exception 'checkpoint_changed' using errcode = 'PS409';
  end if;
  select created_at into boundary_time from public.ai_messages
    where id = p_boundary_id and conversation_id = p_id and user_id = auth.uid();
  if not found then raise exception 'branch_changed' using errcode = 'PS409'; end if;

  select jsonb_agg(jsonb_build_object('id', m.id, 'revision', m.revision) order by m.created_at, m.id)
    into actual from (
      select id, revision, created_at from public.ai_messages
      where conversation_id = p_id and user_id = auth.uid()
        and (not p_extend or (created_at, id) > (prior.boundary_created_at, prior.boundary_message_id))
        and (created_at, id) <= (boundary_time, p_boundary_id)
      order by created_at, id for update
    ) m;

  -- 消息先加锁，摘要后加锁，顺序与编辑触发的摘要失效一致。
  select updated_at into observed from public.ai_context_checkpoints
    where conversation_id = p_id and user_id = auth.uid() for update;
  if observed is distinct from p_expected or actual is null or actual is distinct from p_messages then
    raise exception 'checkpoint_changed' using errcode = 'PS409';
  end if;

  insert into public.ai_context_checkpoints(
    conversation_id, user_id, boundary_message_id, boundary_created_at,
    summary, source_fingerprint, estimated_tokens, updated_at
  ) values (
    p_id, auth.uid(), p_boundary_id, boundary_time, p_summary, p_fingerprint, p_tokens,
    greatest(clock_timestamp(), observed + interval '1 microsecond')
  ) on conflict (conversation_id) do update set
    boundary_message_id = excluded.boundary_message_id, boundary_created_at = excluded.boundary_created_at,
    summary = excluded.summary, source_fingerprint = excluded.source_fingerprint,
    estimated_tokens = excluded.estimated_tokens, updated_at = excluded.updated_at
  returning updated_at into strict saved_at;
  return saved_at;
end;
$$;

revoke all on function public.save_ai_context_checkpoint(uuid,timestamptz,boolean,jsonb,uuid,text,text,integer)
  from public, anon, authenticated;
grant execute on function public.save_ai_context_checkpoint(uuid,timestamptz,boolean,jsonb,uuid,text,text,integer)
  to authenticated;

commit;
