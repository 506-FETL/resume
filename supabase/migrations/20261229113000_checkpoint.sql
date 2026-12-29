begin;
-- release: maintenance

-- 和追加、重写分支、删除一致，编辑先锁一条会话再锁要改的消息。
-- 否则正文修改已触发摘要失效、但尚未提交时，另一事务仍可能为旧正文写回摘要。
create or replace function public.edit_assistant_message(
  p_conversation_id uuid, p_message_id uuid, p_expected jsonb, p_next jsonb
) returns public.ai_messages language plpgsql security definer set search_path = '' as $$
declare
  saved public.ai_messages%rowtype;
  tool_id text;
  idx integer;
  matches integer;
  merged jsonb;
begin
  perform 1 from public.ai_conversations
    where id = p_conversation_id and user_id = auth.uid() and removal_stamp is null for no key update;
  if not found then raise exception 'message_unavailable' using errcode = 'PS409'; end if;

  select * into saved from public.ai_messages
  where id = p_message_id and conversation_id = p_conversation_id
    and user_id = auth.uid() and role = 'assistant' for update;
  if not found then raise exception 'message_unavailable' using errcode = 'PS409'; end if;

  if jsonb_typeof(p_next) = 'array' then
    -- 旧队列没有原值，只能确认已保存的同一结果。
    if saved.parts = p_next then return saved; end if;
    if saved.parts is distinct from p_expected then
      raise exception 'message_changed' using errcode = 'PS409';
    end if;
    merged := p_next;
  elsif p_next ->> 'type' = 'tool-call' and p_expected ->> 'type' = 'tool-call' then
    tool_id := nullif(p_next ->> 'toolCallId', '');
    if tool_id is null or tool_id is distinct from p_expected ->> 'toolCallId'
       or p_next ->> 'toolName' is distinct from p_expected ->> 'toolName' then
      raise exception 'invalid_message_edit' using errcode = '22023';
    end if;
    select count(*), min(ord) - 1 into matches, idx
    from jsonb_array_elements(saved.parts) with ordinality as p(part, ord)
    where part ->> 'type' = 'tool-call' and part ->> 'toolCallId' = tool_id;
    if matches <> 1 then raise exception 'tool_changed' using errcode = 'PS409'; end if;
    if saved.parts -> idx = p_next then return saved; end if;
    if saved.parts -> idx is distinct from p_expected then
      raise exception 'tool_changed' using errcode = 'PS409';
    end if;
    merged := jsonb_set(saved.parts, array[idx::text], p_next, false);
  else
    raise exception 'invalid_message_edit' using errcode = '22023';
  end if;

  update public.ai_messages set parts = merged
  where id = p_message_id and user_id = auth.uid() and conversation_id = p_conversation_id
  returning * into strict saved;
  return saved;
end;
$$;

-- 分支重写会删除后续消息及其边界。原地编辑只增加 revision。
-- 对给定边界比较数量与修订总和，无须传输消息目录或锁定历史记录。
create function public.save_ai_context_checkpoint(
  p_id uuid, p_expected timestamptz, p_extend boolean, p_count integer, p_revision_sum bigint,
  p_boundary_id uuid, p_summary text, p_fingerprint text, p_tokens integer
) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  prior public.ai_context_checkpoints%rowtype;
  boundary_time timestamptz;
  saved_at timestamptz;
begin
  select m.created_at into boundary_time from public.ai_messages m
    join public.ai_conversations c on c.id = m.conversation_id and c.user_id = m.user_id
    where m.id = p_boundary_id and m.conversation_id = p_id and m.user_id = auth.uid()
      and c.removal_stamp is null
    -- 编辑进行中就返回分支冲突。摘要不排队，也不锁历史消息。
    for share of c skip locked;
  if not found then raise exception 'branch_changed' using errcode = 'PS409'; end if;

  select * into prior from public.ai_context_checkpoints where conversation_id = p_id and user_id = auth.uid();
  if p_extend is null or prior.updated_at is distinct from p_expected or
     (p_extend and (prior.updated_at is null or prior.source_fingerprint is distinct from p_fingerprint)) then
    raise exception 'checkpoint_changed' using errcode = 'PS409';
  end if;
  if not exists (
    select 1 from public.ai_messages m
      where m.conversation_id = p_id and m.user_id = auth.uid()
        and (not p_extend or (m.created_at,m.id) > (prior.boundary_created_at,prior.boundary_message_id))
        and (m.created_at,m.id) <= (boundary_time,p_boundary_id)
      having count(*) = p_count and sum(m.revision) = p_revision_sum
  ) then raise exception 'branch_changed' using errcode = 'PS409'; end if;

  if p_expected is null then
    insert into public.ai_context_checkpoints(
      conversation_id, user_id, boundary_message_id, boundary_created_at,
      summary, source_fingerprint, estimated_tokens, updated_at
    ) values (
      p_id, auth.uid(), p_boundary_id, boundary_time, p_summary, p_fingerprint, p_tokens, clock_timestamp()
    ) on conflict (conversation_id) do nothing returning updated_at into saved_at;
  else
    update public.ai_context_checkpoints set
      boundary_message_id = p_boundary_id, boundary_created_at = boundary_time,
      summary = p_summary, source_fingerprint = p_fingerprint, estimated_tokens = p_tokens,
      updated_at = greatest(clock_timestamp(), p_expected + interval '1 microsecond')
      where conversation_id = p_id and user_id = auth.uid() and updated_at = p_expected
      returning updated_at into saved_at;
  end if;
  if saved_at is null then raise exception 'checkpoint_changed' using errcode = 'PS409'; end if;
  return saved_at;
end;
$$;
revoke all on function public.save_ai_context_checkpoint(uuid,timestamptz,boolean,integer,bigint,uuid,text,text,integer)
  from public, anon, authenticated;
grant execute on function public.save_ai_context_checkpoint(uuid,timestamptz,boolean,integer,bigint,uuid,text,text,integer)
  to authenticated;

-- 旧页面传入有序的消息 ID 和修订号。保留这组校验，再复用新版提交点，无须锁定历史消息。
-- 旧页面全部退出后可删除 p_messages jsonb 的八参重载。
create or replace function public.save_ai_context_checkpoint(
  p_id uuid, p_expected timestamptz, p_extend boolean, p_messages jsonb,
  p_boundary_id uuid, p_summary text, p_fingerprint text, p_tokens integer
) returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  actual jsonb;
  revisions bigint;
begin
  select jsonb_agg(jsonb_build_object('id',m.id,'revision',m.revision) order by m.created_at,m.id),
    sum(m.revision) into actual,revisions
  from public.ai_messages m
  join public.ai_messages b on b.id = p_boundary_id and b.conversation_id = m.conversation_id and b.user_id = m.user_id
  left join public.ai_context_checkpoints prior on prior.conversation_id = m.conversation_id and prior.user_id = m.user_id
  where m.conversation_id = p_id and m.user_id = auth.uid()
    and (not p_extend or (m.created_at,m.id) > (prior.boundary_created_at,prior.boundary_message_id))
    and (m.created_at,m.id) <= (b.created_at,b.id);
  if actual is null or actual is distinct from p_messages then
    raise exception 'branch_changed' using errcode = 'PS409';
  end if;
  return public.save_ai_context_checkpoint(p_id,p_expected,p_extend,jsonb_array_length(actual),
    revisions,p_boundary_id,p_summary,p_fingerprint,p_tokens);
end;
$$;
commit;
