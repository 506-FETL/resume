-- 未携带原版本的整组替换不能与增量协议共存。
drop function public.set_experience_source_relations(uuid, text, uuid, jsonb);

create function public.change_experience_source_relations(
  p_owner uuid, p_target text, p_target_id uuid, p_changes jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  change record;
  linked_version uuid;
  result jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 4141));

  if p_target = 'conversation' then
    perform 1 from public.ai_conversations
      where id = p_target_id and user_id = p_owner for share;
  elsif p_target = 'resume' then
    perform 1 from public.resume_config
      where resume_id = p_target_id and user_id = p_owner for share;
  else
    raise exception 'invalid_target';
  end if;

  if not found then raise exception 'target_not_found'; end if;

  if jsonb_typeof(p_changes) is distinct from 'array'
     or jsonb_array_length(p_changes) not between 1 and 200 then
    raise exception 'invalid_relation';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_changes) c
    where not (c ?& array['sourceId', 'expectedVersionId', 'versionId'])
       or c->>'sourceId' is null
       or coalesce(c->>'expectedVersionId', c->>'versionId') is null
  ) or exists (
    select 1 from jsonb_array_elements(p_changes) c
    group by (c->>'sourceId')::uuid having count(*) > 1
  ) then
    raise exception 'invalid_relation';
  end if;

  for change in
    select (c->>'sourceId')::uuid as source_id,
           (c->>'expectedVersionId')::uuid as expected_version,
           (c->>'versionId')::uuid as next_version
      from jsonb_array_elements(p_changes) c
  loop
    -- 历史版本可以继续使用，但附件只能留在原会话。
    if not exists (
      select 1 from public.experience_sources s
      where s.id = change.source_id and s.owner_id = p_owner and s.status = 'ready'
        and (s.conversation_id is null or
             (p_target = 'conversation' and s.conversation_id = p_target_id))
        and not exists (
          select 1 from unnest(array[change.expected_version, change.next_version]) requested(id)
          where requested.id is not null and not exists (
            select 1 from public.experience_source_versions v
            where v.id = requested.id and v.source_id = s.id and v.owner_id = p_owner
          )
        )
    ) then
      raise exception 'source_not_found';
    end if;

    select r.version_id into linked_version
      from public.experience_source_relations r
      where r.owner_id = p_owner and r.source_id = change.source_id and
        ((p_target = 'conversation' and r.conversation_id = p_target_id) or
         (p_target = 'resume' and r.resume_id = p_target_id))
      for update;

    -- 同一结果直接确认，不重建记录或改动其它资料的顺序。
    if linked_version is not distinct from change.next_version then continue; end if;
    if linked_version is distinct from change.expected_version then
      raise exception 'relation_conflict';
    end if;

    if change.next_version is null then
      delete from public.experience_source_relations
      where owner_id = p_owner and source_id = change.source_id and
        ((p_target = 'conversation' and conversation_id = p_target_id) or
         (p_target = 'resume' and resume_id = p_target_id));
    elsif linked_version is null then
      insert into public.experience_source_relations(
        owner_id, source_id, version_id, conversation_id, resume_id
      ) values (
        p_owner, change.source_id, change.next_version,
        case when p_target = 'conversation' then p_target_id end,
        case when p_target = 'resume' then p_target_id end
      );
    else
      update public.experience_source_relations set version_id = change.next_version
      where owner_id = p_owner and source_id = change.source_id and
        ((p_target = 'conversation' and conversation_id = p_target_id) or
         (p_target = 'resume' and resume_id = p_target_id));
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
    'sourceId', r.source_id, 'versionId', r.version_id, 'name', s.name,
    'currentVersionId', s.current_version_id, 'updatedAt', s.updated_at
  ) order by r.created_at, r.source_id), '[]'::jsonb) into result
    from public.experience_source_relations r
    join public.experience_sources s on s.id = r.source_id and s.owner_id = r.owner_id
    where r.owner_id = p_owner and s.status = 'ready'
      and (s.conversation_id is null or s.conversation_id = r.conversation_id)
      and ((p_target = 'conversation' and r.conversation_id = p_target_id) or
           (p_target = 'resume' and r.resume_id = p_target_id));

  if jsonb_array_length(result) > 200 then raise exception 'relation_limit'; end if;

  return result;
end;
$$;

revoke all on function public.change_experience_source_relations(uuid, text, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.change_experience_source_relations(uuid, text, uuid, jsonb)
  to service_role;

-- 名称仅在新建或明确改名时写入。换版粘贴的改名意图随原操作保存，
-- 原件上传和旧操作没有这两个值，完成阶段不能从文件标题推断改名。
alter table public.experience_source_operations
  add column expected_name text,
  add column requested_name text,
  add constraint experience_source_operations_name_pair
    check ((expected_name is null) = (requested_name is null));

create function public.rename_experience_source(
  p_owner uuid, p_source uuid, p_expected_name text, p_name text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  source public.experience_sources;
begin
  select * into source from public.experience_sources
    where id = p_source and owner_id = p_owner for update;

  if not found then raise exception 'source_not_found'; end if;
  if source.status <> 'ready' then raise exception 'source_unavailable'; end if;
  if source.name = p_name then return to_jsonb(source); end if;
  if source.name is distinct from p_expected_name then
    raise exception 'source_name_conflict';
  end if;

  update public.experience_sources set name = p_name, updated_at = clock_timestamp()
    where id = p_source and owner_id = p_owner returning * into source;

  return to_jsonb(source);
end;
$$;

revoke all on function public.rename_experience_source(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.rename_experience_source(uuid, uuid, text, text)
  to service_role;

drop function public.reserve_experience_source(uuid, uuid, uuid, text, text, text, text, boolean, uuid);

create function public.reserve_experience_source(
  p_owner uuid, p_operation uuid, p_source uuid, p_name text, p_kind text,
  p_hash text, p_request_hash text, p_has_file boolean,
  p_conversation uuid default null, p_expected_name text default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  op public.experience_source_operations;
  source public.experience_sources;
  existing public.experience_source_versions;
  new_version uuid := gen_random_uuid();
  object_key text;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 4141));

  if p_conversation is not null and not exists (
    select 1 from public.ai_conversations where id = p_conversation and user_id = p_owner
  ) then
    raise exception 'target_not_found';
  end if;

  if p_expected_name is not null and (p_source is null or p_kind <> 'paste' or p_has_file) then
    raise exception 'operation_conflict';
  end if;

  select * into op from public.experience_source_operations
    where owner_id = p_owner and operation_id = p_operation for update;

  if found then
    if op.request_hash is distinct from p_request_hash
       or (p_source is not null and p_source <> op.source_id)
       or op.expected_name is distinct from p_expected_name
       or (op.requested_name is not null and op.requested_name is distinct from p_name) then
      raise exception 'operation_conflict';
    end if;

    select * into source from public.experience_sources
      where id = op.source_id and owner_id = p_owner;

    if not found then raise exception 'source_not_found'; end if;
    if source.conversation_id is distinct from p_conversation then raise exception 'source_scope_mismatch'; end if;
    if source.status in ('deleting', 'delete-failed') then raise exception 'source_unavailable'; end if;

    if op.status <> 'ready' then
      update public.experience_source_operations set status = 'pending', updated_at = now()
        where owner_id = p_owner and operation_id = p_operation;
    end if;

    return jsonb_build_object('source', to_jsonb(source), 'versionId', op.version_id,
      'objectKey', op.object_key, 'ready', op.status = 'ready', 'reused', op.reused);
  end if;

  if p_source is not null then
    select * into source from public.experience_sources
      where id = p_source and owner_id = p_owner for update;

    if not found then raise exception 'source_not_found'; end if;
    if source.conversation_id is distinct from p_conversation then raise exception 'source_scope_mismatch'; end if;
    if source.status in ('deleting', 'delete-failed') then raise exception 'source_unavailable'; end if;

    select * into existing from public.experience_source_versions
      where source_id = p_source and content_hash = p_hash and source_kind = p_kind;
  else
    select v.* into existing
      from public.experience_source_versions v join public.experience_sources s on s.id = v.source_id
      where v.owner_id = p_owner and v.content_hash = p_hash and v.source_kind = p_kind and s.name = p_name
        and s.conversation_id is not distinct from p_conversation and s.status = 'ready' and s.current_version_id = v.id
      order by v.created_at desc limit 1 for share of s;

    if found then select * into source from public.experience_sources where id = existing.source_id; end if;
  end if;

  if existing.id is not null then
    if p_source is not null then
      if p_expected_name is not null then
        perform public.rename_experience_source(p_owner, p_source, p_expected_name, p_name);
      end if;

      update public.experience_sources set current_version_id = existing.id, kind = p_kind,
        preview_text = left(regexp_replace(existing.extracted_text, '\s+', ' ', 'g'), 160),
        status = 'ready', updated_at = clock_timestamp()
        where id = source.id and owner_id = p_owner returning * into source;
    end if;

    insert into public.experience_source_operations(
      owner_id, operation_id, source_id, version_id, request_hash, status, reused, expected_name, requested_name
    ) values (
      p_owner, p_operation, source.id, existing.id, p_request_hash, 'ready', true,
      p_expected_name, case when p_expected_name is not null then p_name end
    );

    return jsonb_build_object('source', to_jsonb(source), 'versionId', existing.id,
      'objectKey', null, 'ready', true, 'reused', true);
  end if;

  if source.id is null then
    insert into public.experience_sources(owner_id, conversation_id, name, kind)
      values(p_owner, p_conversation, p_name, p_kind) returning * into source;
  end if;

  object_key := case when p_has_file then p_owner::text || '/' || source.id::text || '/' || new_version::text end;

  insert into public.experience_source_operations(
    owner_id, operation_id, source_id, version_id, request_hash, object_key, expected_name, requested_name
  ) values (
    p_owner, p_operation, source.id, new_version, p_request_hash, object_key,
    p_expected_name, case when p_expected_name is not null then p_name end
  );

  return jsonb_build_object('source', to_jsonb(source), 'versionId', new_version,
    'objectKey', object_key, 'ready', false, 'reused', false);
end;
$$;

revoke all on function public.reserve_experience_source(uuid, uuid, uuid, text, text, text, text, boolean, uuid, text)
  from public, anon, authenticated;
grant execute on function public.reserve_experience_source(uuid, uuid, uuid, text, text, text, text, boolean, uuid, text)
  to service_role;

create or replace function public.finish_experience_source(p_owner uuid, p_operation uuid, p_input jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  op public.experience_source_operations;
  source public.experience_sources;
  existing public.experience_source_versions;
  v_version_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 4141));

  select * into op from public.experience_source_operations
    where owner_id = p_owner and operation_id = p_operation for update;
  if not found then raise exception 'operation_not_found'; end if;
  if (p_input ? 'requestHash' or op.expected_name is not null)
     and op.request_hash is distinct from p_input->>'requestHash' then
    raise exception 'operation_conflict';
  end if;

  select * into source from public.experience_sources
    where id = op.source_id and owner_id = p_owner for update;
  if not found then raise exception 'source_not_found'; end if;
  if source.status in ('deleting', 'delete-failed') then raise exception 'source_unavailable'; end if;
  if op.status = 'ready' then
    return jsonb_build_object('source', to_jsonb(source), 'versionId', op.version_id, 'reused', op.reused);
  end if;

  if op.expected_name is not null then
    perform public.rename_experience_source(p_owner, op.source_id, op.expected_name, op.requested_name);
  end if;

  select * into existing from public.experience_source_versions
    where source_id = source.id and content_hash = p_input->>'contentHash' and source_kind = p_input->>'kind';
  v_version_id := coalesce(existing.id, op.version_id);

  if existing.id is null then
    insert into public.experience_source_versions(
      id, source_id, owner_id, source_name, content_hash, source_kind, object_key, file_name, file_mime,
      file_size, extractor_version, extracted_text, text_length, block_count
    ) values (
      v_version_id, source.id, p_owner, p_input->>'sourceName', p_input->>'contentHash', p_input->>'kind',
      op.object_key, p_input->>'fileName', p_input->>'fileMime', (p_input->>'fileSize')::integer,
      (p_input->>'extractorVersion')::integer, p_input->>'text', (p_input->>'textLength')::integer,
      jsonb_array_length(p_input->'blocks')
    );

    insert into public.experience_source_blocks(version_id, block_id, ordinal, text, start_offset, end_offset, page)
      select v_version_id, b.value->>'id', b.ordinality::integer - 1, b.value->>'text',
        (b.value->>'start')::integer, (b.value->>'end')::integer, (b.value->>'page')::integer
      from jsonb_array_elements(p_input->'blocks') with ordinality b;
  end if;

  update public.experience_sources set kind = p_input->>'kind', status = 'ready', current_version_id = v_version_id,
    preview_text = left(regexp_replace(p_input->>'text', '\s+', ' ', 'g'), 160), updated_at = clock_timestamp()
    where id = source.id and owner_id = p_owner returning * into source;
  update public.experience_source_operations set status = 'ready', version_id = v_version_id,
    reused = existing.id is not null, updated_at = now()
    where owner_id = p_owner and operation_id = p_operation;

  return jsonb_build_object('source', to_jsonb(source), 'versionId', v_version_id,
    'reused', existing.id is not null, 'unusedObjectKey', case when existing.id is not null then op.object_key end);
end;
$$;
