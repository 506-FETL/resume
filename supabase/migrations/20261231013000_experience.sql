begin;
-- release: maintenance
-- 只在资料存续期间保留创建、换版回执。旧上传的原件路径仍供删除时清理。
delete from public.experience_source_operations where source_id is null;
alter table public.experience_source_operations
  drop column request_hash,
  drop constraint experience_source_operations_source_id_fkey,
  add foreign key (source_id) references public.experience_sources(id) on delete cascade;
drop trigger advance_experience_revision on public.experience_sources;
drop function private.advance_experience_revision();

CREATE OR REPLACE FUNCTION public.save_experience_source(p_owner uuid,p_operation uuid,p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  target uuid := (p_input->>'sourceId')::uuid;
  conversation uuid := (p_input->>'conversationId')::uuid;
  revision timestamptz := (p_input->>'expectedRevision')::timestamptz;
  previous_name text := p_input->>'expectedName';
  path text := p_input->>'objectKey';
  version uuid := gen_random_uuid();
  source public.experience_sources;
  op public.experience_source_operations;
  existing public.experience_source_versions;
BEGIN
  INSERT INTO public.experience_source_operations(owner_id,operation_id,version_id)
    VALUES (p_owner,p_operation,version)
    ON CONFLICT (owner_id,operation_id) DO NOTHING;

  IF NOT FOUND THEN
    SELECT * INTO op FROM public.experience_source_operations
      WHERE owner_id=p_owner AND operation_id=p_operation;

    SELECT * INTO source FROM public.experience_sources
      WHERE id=op.source_id AND owner_id=p_owner AND status='ready';
    IF NOT FOUND OR op.status<>'ready' THEN RAISE EXCEPTION 'operation_missing'; END IF;
    IF NOT EXISTS (
      SELECT FROM public.experience_source_versions WHERE id=op.version_id
        AND source_id=source.id AND content_hash=p_input->>'contentHash'
    ) THEN RAISE EXCEPTION 'operation_conflict'; END IF;
    RETURN jsonb_build_object('source',source,'versionId',op.version_id,'reused',op.reused,
      'unusedObjectKey',CASE WHEN NOT EXISTS (
        SELECT 1 FROM public.experience_source_versions WHERE id=op.version_id AND object_key=path
      ) THEN path END);
  END IF;

  IF split_part(path,'/',1)<>p_owner::text OR
    (previous_name IS NOT NULL AND (target IS NULL OR p_input->>'kind'<>'paste' OR path IS NOT NULL))
  THEN RAISE EXCEPTION 'operation_conflict'; END IF;

  IF conversation IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.ai_conversations WHERE id=conversation AND user_id=p_owner
  ) THEN RAISE EXCEPTION 'target_not_found'; END IF;

  IF target IS NULL THEN
    IF revision IS NOT NULL THEN RAISE EXCEPTION 'operation_conflict'; END IF;
    INSERT INTO public.experience_sources(owner_id,conversation_id,name,kind,status)
      VALUES (p_owner,conversation,p_input->>'name',p_input->>'kind','ready') RETURNING * INTO source;
  ELSE
    SELECT * INTO source FROM public.experience_sources
      WHERE id=target AND owner_id=p_owner FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'source_not_found'; END IF;
    IF source.conversation_id IS DISTINCT FROM conversation THEN RAISE EXCEPTION 'source_scope_mismatch'; END IF;
    IF source.status<>'ready' THEN RAISE EXCEPTION 'source_unavailable'; END IF;
    IF source.updated_at IS DISTINCT FROM revision THEN RAISE EXCEPTION 'source_version_conflict'; END IF;

    SELECT * INTO existing FROM public.experience_source_versions
      WHERE source_id=target AND content_hash=p_input->>'contentHash' AND source_kind=p_input->>'kind';
  END IF;

  IF existing.id IS NULL THEN
    INSERT INTO public.experience_source_versions(
      id,source_id,owner_id,source_name,content_hash,source_kind,object_key,file_name,file_mime,
      file_size,extractor_version,extracted_text,text_length,block_count
    ) VALUES (
      version,source.id,p_owner,p_input->>'sourceName',p_input->>'contentHash',p_input->>'kind',
      path,p_input->>'fileName',p_input->>'fileMime',(p_input->>'fileSize')::integer,
      (p_input->>'extractorVersion')::integer,p_input->>'text',(p_input->>'textLength')::integer,
      jsonb_array_length(p_input->'blocks')
    );
    INSERT INTO public.experience_source_blocks(version_id,block_id,ordinal,text,start_offset,end_offset,page)
      SELECT version,b.value->>'id',b.ordinality::integer-1,b.value->>'text',
        (b.value->>'start')::integer,(b.value->>'end')::integer,(b.value->>'page')::integer
      FROM jsonb_array_elements(p_input->'blocks') WITH ORDINALITY b;
  ELSE
    version := existing.id;
  END IF;

  UPDATE public.experience_sources SET
    updated_at=clock_timestamp(),name=CASE WHEN previous_name IS NULL THEN source.name ELSE p_input->>'name' END,
    kind=p_input->>'kind',current_version_id=version,
    preview_text=left(regexp_replace(coalesce(existing.extracted_text,p_input->>'text'),'\s+',' ','g'),160)
    WHERE id=source.id RETURNING * INTO source;
  UPDATE public.experience_source_operations SET
    source_id=source.id,version_id=version,reused=existing.id IS NOT NULL
    WHERE owner_id=p_owner AND operation_id=p_operation;

  RETURN jsonb_build_object('source',source,'versionId',version,'reused',existing.id IS NOT NULL,
    'unusedObjectKey',CASE WHEN existing.id IS NOT NULL THEN path END);
END;
$$;
create or replace function public.change_experience_source_relations(
  p_owner uuid, p_target text, p_target_id uuid, p_changes jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  result jsonb;
begin

  if p_target = 'conversation' then
    perform 1 from public.ai_conversations
      where id = p_target_id and user_id = p_owner;
  elsif p_target = 'resume' then
    perform 1 from public.resume_config
      where resume_id = p_target_id and user_id = p_owner;
  else
    raise exception 'invalid_target';
  end if;

  if not found then raise exception 'target_not_found'; end if;

  if jsonb_typeof(p_changes) is distinct from 'array'
     or jsonb_array_length(p_changes) not between 1 and 200 then
    raise exception 'invalid_relation';
  end if;

  -- 已选版本可以是历史版本。会话内附件只能关联原会话。
  if exists (
    select from jsonb_array_elements(p_changes) c
    where not (c ? 'versionId') or not exists (
      select from public.experience_sources s
      where s.id=(c->>'sourceId')::uuid and s.owner_id=p_owner and s.status='ready'
        and (s.conversation_id is null or (p_target='conversation' and s.conversation_id=p_target_id))
        and (c->>'versionId' is null or exists (
          select from public.experience_source_versions v
          where v.id=(c->>'versionId')::uuid and v.source_id=s.id
        ))
    )
  ) then raise exception 'source_not_found'; end if;

  delete from public.experience_source_relations r using jsonb_array_elements(p_changes) c
    where r.owner_id=p_owner and r.source_id=(c->>'sourceId')::uuid
      and r.version_id is distinct from (c->>'versionId')::uuid
      and ((p_target='conversation' and r.conversation_id=p_target_id) or
           (p_target='resume' and r.resume_id=p_target_id));
  insert into public.experience_source_relations(owner_id,source_id,version_id,conversation_id,resume_id)
    select p_owner,(c->>'sourceId')::uuid,(c->>'versionId')::uuid,
      case when p_target='conversation' then p_target_id end,
      case when p_target='resume' then p_target_id end
    from jsonb_array_elements(p_changes) c where c->>'versionId' is not null
    on conflict do nothing;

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

commit;
