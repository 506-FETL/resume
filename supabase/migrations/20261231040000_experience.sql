begin;
-- release: maintenance

-- 创建号只需随资料保存。未完成旧上传的文件路径仍由删除入口清理。
alter table public.experience_sources
  add column creation_operation_id uuid,
  add column legacy_object_keys text[],
  add unique (owner_id,creation_operation_id);

update public.experience_sources s set
  creation_operation_id = old.creation, legacy_object_keys = old.paths
from (
  select o.source_id,
    (array_agg(o.operation_id order by o.created_at,o.operation_id)
      filter (where o.status='ready'))[1] as creation,
    array_agg(distinct o.object_key)
      filter (where o.object_key is not null and v.id is null) as paths
  from public.experience_source_operations o
  left join public.experience_source_versions v
    on v.source_id=o.source_id and v.object_key=o.object_key
  group by o.source_id
) old where s.id=old.source_id;

create or replace function public.save_experience_source(p_owner uuid,p_operation uuid,p_input jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  target uuid := (p_input->>'sourceId')::uuid;
  conversation uuid := (p_input->>'conversationId')::uuid;
  path text := p_input->>'objectKey';
  version uuid := gen_random_uuid();
  source public.experience_sources;
  existing public.experience_source_versions;
begin
  if p_operation is null or split_part(path,'/',1)<>p_owner::text then
    raise exception 'operation_conflict';
  end if;
  if conversation is not null and not exists (
    select from public.ai_conversations where id=conversation and user_id=p_owner
  ) then raise exception 'target_not_found'; end if;

  if target is null then
    insert into public.experience_sources(owner_id,conversation_id,name,kind,status,creation_operation_id)
      values (p_owner,conversation,p_input->>'name',p_input->>'kind','ready',p_operation)
      on conflict(owner_id,creation_operation_id) do nothing returning * into source;
    if not found then
      select * into strict source from public.experience_sources
        where owner_id=p_owner and creation_operation_id=p_operation;
    end if;
  else
    select * into source from public.experience_sources
      where id=target and owner_id=p_owner for update;
    if not found then raise exception 'source_not_found'; end if;
  end if;
  if source.conversation_id is distinct from conversation then raise exception 'source_scope_mismatch'; end if;
  if source.status<>'ready' then raise exception 'source_unavailable'; end if;

  if source.current_version_id is not null then
    select * into existing from public.experience_source_versions
      where source_id=source.id and content_hash=p_input->>'contentHash' and source_kind=p_input->>'kind';
    if target is null and existing.id is null then raise exception 'operation_conflict'; end if;
    if target is null or source.current_version_id is distinct from (p_input->>'expectedVersionId')::uuid then
      if target is not null and (source.current_version_id is distinct from existing.id or
          ((p_input->>'rename')::boolean and source.name is distinct from p_input->>'name')) then
        raise exception 'source_version_conflict';
      end if;
      return jsonb_build_object('source',source,'versionId',existing.id,'reused',true,
        'unusedObjectKey',case when path is distinct from existing.object_key then path end);
    end if;
  end if;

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

  update public.experience_sources set
    updated_at=clock_timestamp(),name=case when (p_input->>'rename')::boolean then p_input->>'name' else source.name end,
    kind=p_input->>'kind',current_version_id=version,
    preview_text=left(regexp_replace(coalesce(existing.extracted_text,p_input->>'text'),'\s+',' ','g'),160)
    where id=source.id returning * into source;

  return jsonb_build_object('source',source,'versionId',version,'reused',existing.id is not null,
    'unusedObjectKey',case when existing.id is not null and path is distinct from existing.object_key then path end);
end;
$$;

drop function public.begin_delete_archived_source(uuid,uuid,timestamptz),
  public.begin_delete_experience_source(uuid,uuid), private.begin_delete_experience_source(uuid,uuid);

-- 仅在原件清理成功后才移除资料行，存储服务失败时可按同一资料重试。
create function public.begin_delete_experience_source(
  p_owner uuid,p_source uuid,p_conversation uuid,p_version uuid
) returns text[] language plpgsql security definer set search_path='' as $$
declare
  source public.experience_sources;
begin
  select * into source from public.experience_sources
    where id=p_source and owner_id=p_owner and conversation_id is not distinct from p_conversation for update;
  if not found then return '{}'; end if;
  if p_conversation is null and source.current_version_id is distinct from p_version then
    raise exception 'source_changed';
  end if;
  update public.experience_sources set status='deleting' where id=p_source;
  return array(
    select object_key from public.experience_source_versions where source_id=p_source and object_key is not null
    union select unnest(source.legacy_object_keys)
  );
end;
$$;
revoke all on function public.begin_delete_experience_source from public,anon,authenticated;
grant execute on function public.begin_delete_experience_source to service_role;
drop table public.experience_source_operations;

-- 搜索词留在 POST 正文内。RLS 限定本人，空页也返回实际总数。
create function public.list_experience_sources(p_query text,p_kind text,p_offset integer)
returns table(items jsonb,total bigint) language sql stable security invoker set search_path='' as $$
  with matches as not materialized (
    select id,name,kind,status,current_version_id as "currentVersionId",preview_text as "previewText",
      created_at as "createdAt",updated_at as "updatedAt"
    from public.experience_sources
    where owner_id=(select auth.uid()) and conversation_id is null
      and (p_kind is null or (kind='paste')=(p_kind='paste'))
      and (p_query='' or strpos(lower(name),lower(p_query))>0)
  )
  select coalesce((select jsonb_agg(t order by t."updatedAt" desc,t.id)
    from (select * from matches order by "updatedAt" desc,id offset p_offset limit 10) t),'[]'::jsonb),
    (select count(*) from matches);
$$;
revoke all on function public.list_experience_sources from public,anon,service_role;
grant execute on function public.list_experience_sources to authenticated;

commit;
