begin;

-- 所有新增消息先锁定会话。替换分支时还要锁住原消息，与单条工具修改互斥。
-- 使用客户端一次提交固定的消息 ID 作为回执。核对时不能重建已被替换的旧消息。
create or replace function public.write_ai_message(
  p_conversation_id uuid, p_user_id uuid, p_message_id uuid,
  p_role text, p_parts jsonb, p_reply_to uuid, p_branch jsonb, p_check_only boolean
) returns public.ai_messages
language plpgsql security definer set search_path = '' as $$
declare
  saved public.ai_messages%rowtype;
  boundary_id uuid;
  boundary_time timestamptz;
  actual jsonb;
  check_sources boolean;
  citation jsonb;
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

  -- 与删除会话、删除资料统一取锁顺序。普通消息和纯回执查询不占档案锁。
  check_sources := not p_check_only and p_branch is not null
    and p_parts @> '[{"type":"reference","kind":"experience"}]'::jsonb;
  if check_sources then
    perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 4141));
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
    -- 只在首次替换时验证。一个来源可能出现多个版本，不按来源 ID 合并，
    -- 不把仍可读的旧版替换成最新版。持锁到新提问与删除旧分支一并提交。
    if check_sources then
      for citation in
        select value from jsonb_array_elements(p_parts)
        where value->>'type' = 'reference' and value->>'kind' = 'experience'
      loop
        begin
          perform 1
          from public.experience_sources s
          join public.experience_source_versions v on v.source_id = s.id and v.owner_id = s.owner_id
          where s.owner_id = p_user_id and s.id = (citation->>'id')::uuid
            and v.id = (citation->>'versionId')::uuid and s.status = 'ready'
            and (s.conversation_id is null or s.conversation_id = p_conversation_id)
          for share of s, v;
          if not found then raise exception 'source_version_unavailable' using errcode = 'PS422'; end if;
        exception when invalid_text_representation then
          raise exception 'source_version_unavailable' using errcode = 'PS422';
        end;
      end loop;
    end if;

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

commit;
