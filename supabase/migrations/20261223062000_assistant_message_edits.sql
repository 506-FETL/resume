begin;

-- 普通工具重试、撤销只拥有对应工具片段。重做文件回答还会替换正文，
-- 此时必须核对整条原消息。比较与修改在同一个消息行锁内完成。
create function public.edit_assistant_message(
  p_conversation_id uuid, p_message_id uuid, p_expected jsonb, p_next jsonb
) returns public.ai_messages language plpgsql security definer set search_path = '' as $$
declare
  saved public.ai_messages%rowtype;
  tool_id text;
  idx integer;
  matches integer;
  merged jsonb;
begin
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

-- 截断旧对话仍需锁定用户消息。沿用原函数的空搜索路径与会话、用户和角色校验。
alter function public.truncate_ai_messages(uuid,uuid,uuid) security definer;
revoke update on public.ai_messages from public, anon, authenticated;
revoke all on function public.edit_assistant_message(uuid,uuid,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.edit_assistant_message(uuid,uuid,jsonb,jsonb) to authenticated;

commit;
