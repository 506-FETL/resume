begin;
-- release: maintenance

drop function public.write_ai_message, public.edit_assistant_message,
  public.discard_empty_ai_conversation, public.inspect_ai_conversation_removal,
  public.finish_ai_reply, public.rename_ai_conversation, public.save_ai_context_checkpoint;
drop trigger advance_ai_message_revision on public.ai_messages;
drop function private.advance_ai_message_revision;
alter table public.ai_conversations drop column metadata_revision;
alter table public.ai_messages drop column replaces_id;

-- 改名和单条工具记录按原值或修订更新。删除会话仍需先由 Edge 清理附属文件。
grant update(title) on public.ai_conversations to authenticated;
grant update(parts,revision) on public.ai_messages to authenticated;
alter policy ai_messages_update_own on public.ai_messages
  using (user_id = auth.uid() and role = 'assistant')
  with check (user_id = auth.uid() and role = 'assistant' and jsonb_typeof(parts)='array');
grant insert, update, delete on public.ai_context_checkpoints to authenticated;

-- 绑定需要同时核对简历归属，离线简历只在本机选择。
create or replace function public.bind_ai_conversation_resume(p_id uuid, p_expected uuid, p_next uuid)
returns public.ai_conversations language sql security definer set search_path = '' as $$
  update public.ai_conversations set resume_id=p_next
    where id=p_id and user_id=auth.uid() and resume_id is not distinct from p_expected
      and private.current_user_owns_resume(p_next)
    returning *;
$$;

-- 新会话沿用第一条消息的 UUID。超时重发同一条消息只返回已有内容。
create function public.write_ai_message(
  p_conversation_id uuid, p_message_id uuid, p_role text, p_parts jsonb,
  p_reply_to uuid, p_replace_from uuid, p_expected_last uuid, p_title text
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
  thread uuid := coalesce(p_conversation_id,p_message_id);
  conversation public.ai_conversations%rowtype;
  saved public.ai_messages%rowtype;
  latest uuid;
  boundary timestamptz;
begin
  if owner is null or p_role not in ('user','assistant') or p_role is null
    or jsonb_typeof(p_parts) is distinct from 'array' or p_parts='[]'
    or (p_role='assistant') is distinct from (p_reply_to is not null)
    or (p_role='assistant' and p_replace_from is not null) then
    raise exception 'invalid_message' using errcode='22023';
  end if;
  if p_conversation_id is null and p_role='user' then
    insert into public.ai_conversations(id,user_id) values(thread,owner) on conflict(id) do nothing;
  end if;
  select * into conversation from public.ai_conversations
    where id=thread and user_id=owner for update;
  if not found then raise exception 'conversation_unavailable' using errcode='42501'; end if;

  select * into saved from public.ai_messages
    where id=p_message_id and user_id=owner and conversation_id=thread and role=p_role;
  if found then return jsonb_build_object('message',saved,'conversation',conversation); end if;

  if p_reply_to is not null or p_replace_from is not null then
    select id into latest from public.ai_messages where conversation_id=thread and user_id=owner
      order by created_at desc,id desc limit 1;
    if latest is null or latest is distinct from coalesce(p_reply_to,p_expected_last) then
      raise exception 'message_changed' using errcode='PS409';
    end if;
  end if;

  if p_replace_from is not null then
    select created_at into boundary from public.ai_messages
      where conversation_id=thread and user_id=owner and id=p_replace_from and role='user';
    if not found then raise exception 'question_changed' using errcode='PS409'; end if;

    -- 删除后文之前核对引用的版本仍可用，允许本人的旧版资料。
    if exists (
      select from jsonb_array_elements(p_parts) ref
      where ref->>'type'='reference' and ref->>'kind'='experience' and not exists (
        select from public.experience_sources s join public.experience_source_versions v on v.source_id=s.id
        where s.owner_id=owner and v.owner_id=owner and s.status='ready'
          and (s.conversation_id is null or s.conversation_id=thread)
          and s.id::text=ref->>'id' and v.id::text=ref->>'versionId'
      )
    ) then raise exception 'source_version_unavailable' using errcode='PS422'; end if;

    delete from public.ai_messages where conversation_id=thread and user_id=owner
      and (created_at,id)>=(boundary,p_replace_from);
  end if;

  insert into public.ai_messages(id,user_id,conversation_id,role,parts,reply_to)
    values(p_message_id,owner,thread,p_role,p_parts,p_reply_to) returning * into saved;
  if p_role='user' then
    update public.ai_conversations set updated_at=saved.created_at,
      title=case when title='新对话' then coalesce(nullif(btrim(p_title),''),title) else title end
      where id=thread returning * into conversation;
  end if;
  return jsonb_build_object('message',saved,'conversation',conversation);
end;
$$;
revoke all on function public.write_ai_message from public,anon,service_role;
grant execute on function public.write_ai_message to authenticated;
commit;
