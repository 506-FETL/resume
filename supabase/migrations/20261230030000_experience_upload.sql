BEGIN;
-- release: maintenance

DROP FUNCTION public.reserve_experience_source(uuid,uuid,uuid,text,text,text,text,boolean,uuid,text,timestamptz,boolean);
DROP FUNCTION public.finish_experience_source(uuid,uuid,jsonb);
DROP FUNCTION public.fail_experience_source_upload(uuid,uuid,text,timestamptz);
DROP FUNCTION private.reserve_experience_source(uuid,uuid,uuid,text,text,text,text,boolean,uuid,text);
DROP FUNCTION private.finish_experience_source(uuid,uuid,jsonb);
DROP FUNCTION private.confirm_shared_experience_upload(uuid,uuid,text);

-- 升级前停用旧写入口并等在途上传结束。保留旧原件路径供删除清理。
UPDATE public.experience_source_operations o SET status='ready', reused=true
  FROM public.experience_source_versions v
  WHERE o.status<>'ready' AND o.source_id=v.source_id AND o.version_id=v.id
    AND o.object_key IS NOT DISTINCT FROM v.object_key;
UPDATE public.experience_source_operations SET status='failed' WHERE status='pending';
UPDATE public.experience_sources SET status='upload-failed' WHERE status='uploading';

-- 删除资料后留存操作号，迟到的重试不能重新创建已删除的资料。
ALTER TABLE public.experience_source_operations
  DROP COLUMN initial_content_hash,
  DROP COLUMN expected_name,
  DROP COLUMN requested_name,
  DROP COLUMN expected_revision,
  ALTER COLUMN status SET DEFAULT 'ready',
  DROP CONSTRAINT experience_source_operations_source_id_fkey,
  ALTER COLUMN source_id DROP NOT NULL,
  ADD FOREIGN KEY (source_id) REFERENCES public.experience_sources(id) ON DELETE SET NULL;
DROP INDEX public.experience_versions_owner_hash;

CREATE OR REPLACE FUNCTION private.begin_delete_experience_source(p_owner uuid,p_source uuid)
RETURNS text[] LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
  UPDATE public.experience_sources SET status='deleting', updated_at=clock_timestamp()
    WHERE id=p_source AND owner_id=p_owner;
  IF NOT FOUND THEN RAISE EXCEPTION 'source_not_found'; END IF;
  RETURN ARRAY(
    SELECT object_key FROM public.experience_source_versions WHERE source_id=p_source AND object_key IS NOT NULL
    UNION
    SELECT object_key FROM public.experience_source_operations WHERE source_id=p_source AND object_key IS NOT NULL
  );
END;
$$;

CREATE FUNCTION public.save_experience_source(p_owner uuid,p_operation uuid,p_input jsonb)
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
  INSERT INTO public.experience_source_operations(owner_id,operation_id,version_id,request_hash)
    VALUES (p_owner,p_operation,version,p_input->>'requestHash')
    ON CONFLICT (owner_id,operation_id) DO NOTHING;

  IF NOT FOUND THEN
    SELECT * INTO op FROM public.experience_source_operations
      WHERE owner_id=p_owner AND operation_id=p_operation;
    IF op.request_hash IS DISTINCT FROM p_input->>'requestHash' THEN RAISE EXCEPTION 'operation_conflict'; END IF;
    SELECT * INTO source FROM public.experience_sources
      WHERE id=op.source_id AND owner_id=p_owner AND status='ready';
    IF NOT FOUND OR op.status<>'ready' THEN RAISE EXCEPTION 'operation_missing'; END IF;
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
    IF previous_name IS NOT NULL AND previous_name<>source.name THEN RAISE EXCEPTION 'source_name_conflict'; END IF;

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
    name=CASE WHEN previous_name IS NULL THEN source.name ELSE p_input->>'name' END,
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
REVOKE ALL ON FUNCTION public.save_experience_source(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_experience_source(uuid,uuid,jsonb) TO service_role;
COMMIT;
