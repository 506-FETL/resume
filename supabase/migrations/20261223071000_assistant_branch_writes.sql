begin;

-- 重生成比较整段消息的身份和修订，避免上传旧回答全文，也能识别中间的工具修改。
alter table public.ai_messages
  add column revision integer not null default 0,
  add column reply_to uuid,
  add column replaces_id uuid;

create function private.advance_ai_message_revision() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.parts is distinct from old.parts then
    new.revision := old.revision + 1;
  end if;
  return new;
end;
$$;

create trigger advance_ai_message_revision
before update of parts on public.ai_messages
for each row execute function private.advance_ai_message_revision();

-- 所有新增消息先锁定会话。替换分支时还要锁住原消息，与单条工具修改互斥。
-- 使用客户端一次提交固定的消息 ID 作为回执。核对时不能重建已被替换的旧消息。
create function public.write_ai_message(
  p_conversation_id uuid, p_user_id uuid, p_message_id uuid,
  p_role text, p_parts jsonb, p_reply_to uuid, p_branch jsonb, p_check_only boolean
) returns public.ai_messages
language plpgsql security definer set search_path = '' as $$
declare
  saved public.ai_messages%rowtype;
  boundary_id uuid;
  boundary_time timestamptz;
  actual jsonb;
  last_id uuid;
  last_time timestamptz;
begin
  if auth.uid() is null or auth.uid() is distinct from p_user_id then
    raise exception 'account_changed' using errcode = '42501';
  end if;

  if p_message_id is null or p_role is null or p_role not in ('user', 'assistant')
     or jsonb_typeof(p_parts) is distinct from 'array' or p_parts = '[]'
     or p_check_only is null or (p_role = 'user' and p_reply_to is not null)
     or (p_branch is not null and (p_role <> 'user' or jsonb_typeof(p_branch) <> 'array'
       or p_branch -> 0 ->> 'id' is null)) then
    raise exception 'invalid_message' using errcode = '22023';
  end if;

  perform 1 from public.ai_conversations
    where id = p_conversation_id and user_id = p_user_id for update;
  if not found then raise exception 'conversation_changed' using errcode = 'PS409'; end if;

  boundary_id := (p_branch -> 0 ->> 'id')::uuid;
  select id, created_at into last_id, last_time from public.ai_messages
    where conversation_id = p_conversation_id and user_id = p_user_id
    order by created_at desc, id desc limit 1;

  select * into saved from public.ai_messages
    where id = p_message_id and conversation_id = p_conversation_id and user_id = p_user_id
    for update;

  if found then
    if saved.role is distinct from p_role or saved.parts is distinct from p_parts
       or saved.reply_to is distinct from p_reply_to
       or saved.replaces_id is distinct from boundary_id
       or (p_role = 'user' and last_id is distinct from saved.id) then
      raise exception 'message_changed' using errcode = 'PS409';
    end if;
    return saved;
  end if;

  if p_check_only then raise exception 'message_missing' using errcode = 'PS409'; end if;

  if p_role = 'assistant' then
    -- 迟到的旧回答不得追加到已改写的对话上。
    if p_reply_to is null or last_id is distinct from p_reply_to or not exists (
      select 1 from public.ai_messages where id = p_reply_to and role = 'user'
        and conversation_id = p_conversation_id and user_id = p_user_id
    ) then raise exception 'reply_target_changed' using errcode = 'PS409'; end if;
  elsif p_branch is not null then
    select created_at into boundary_time from public.ai_messages
      where id = boundary_id and conversation_id = p_conversation_id
        and user_id = p_user_id and role = 'user';
    if not found then raise exception 'branch_changed' using errcode = 'PS409'; end if;

    select jsonb_agg(jsonb_build_object('id', m.id, 'revision', m.revision) order by m.created_at, m.id)
      into actual from (
        select id, revision, created_at from public.ai_messages
        where conversation_id = p_conversation_id and user_id = p_user_id
          and (created_at, id) >= (boundary_time, boundary_id)
        order by created_at, id for update
      ) m;
    if actual is distinct from p_branch then
      raise exception 'branch_changed' using errcode = 'PS409';
    end if;

    delete from public.ai_messages where conversation_id = p_conversation_id
      and user_id = p_user_id and (created_at, id) >= (boundary_time, boundary_id);
  end if;

  -- 等待锁期间事务开始时间可能落后于当前末条，发送顺序以锁内提交的顺序为准。
  insert into public.ai_messages(id, conversation_id, user_id, role, parts, reply_to, replaces_id, created_at)
  values (p_message_id, p_conversation_id, p_user_id, p_role, p_parts, p_reply_to, boundary_id,
          greatest(clock_timestamp(), last_time + interval '1 microsecond'))
  returning * into strict saved;
  return saved;
end;
$$;

revoke insert, update, delete, truncate on public.ai_messages from public, anon, authenticated;
revoke all on function public.truncate_ai_messages(uuid,uuid,uuid) from public, anon, authenticated;
revoke all on function public.write_ai_message(uuid,uuid,uuid,text,jsonb,uuid,jsonb,boolean)
  from public, anon, authenticated;
grant execute on function public.write_ai_message(uuid,uuid,uuid,text,jsonb,uuid,jsonb,boolean)
  to authenticated;

commit;
