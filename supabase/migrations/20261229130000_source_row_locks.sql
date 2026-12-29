BEGIN;
-- release: maintenance

-- 取消首条消息时，只清理由原创建操作留下且从未使用过的会话。
-- 锁定会话后再检查子项，新的消息和关联写入也先锁同一会话。
CREATE FUNCTION public.discard_empty_ai_conversation(
  p_id uuid, p_owner uuid, p_created_revision timestamptz
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_owner THEN
    RAISE EXCEPTION 'account_changed' USING ERRCODE='42501';
  END IF;
  PERFORM 1 FROM public.ai_conversations
    WHERE id=p_id AND user_id=p_owner AND updated_at=p_created_revision
      AND metadata_revision=0 AND resume_id IS NULL AND removal_stamp IS NULL FOR UPDATE;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM public.ai_messages WHERE conversation_id=p_id)
    OR EXISTS (SELECT 1 FROM public.experience_sources WHERE conversation_id=p_id)
    OR EXISTS (SELECT 1 FROM public.experience_source_relations WHERE conversation_id=p_id)
  THEN RETURN false; END IF;

  UPDATE public.ai_conversations SET removal_stamp='empty' WHERE id=p_id AND user_id=p_owner;
  DELETE FROM public.ai_conversations WHERE id=p_id AND user_id=p_owner;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.discard_empty_ai_conversation(uuid,uuid,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.discard_empty_ai_conversation(uuid,uuid,timestamptz) TO authenticated;

-- 只替换已发布函数里的账户锁，保留原函数签名、权限、既有上传回执和重试规则。
-- 待处理预约在并发提交前可能还没有资料行。仅相同命令或同一份新文件需要互斥。
DO $migration$
DECLARE
  routine regprocedure;
  body text;
  original constant text := 'perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 4141));';
  replacement text;
BEGIN
  FOREACH routine IN ARRAY ARRAY[
    'public.reserve_experience_source(uuid,uuid,uuid,text,text,text,text,boolean,uuid,text,timestamptz,boolean)'::regprocedure,
    'private.reserve_experience_source(uuid,uuid,uuid,text,text,text,text,boolean,uuid,text)'::regprocedure,
    'public.finish_experience_source(uuid,uuid,jsonb)'::regprocedure,
    'private.finish_experience_source(uuid,uuid,jsonb)'::regprocedure,
    'public.fail_experience_source_upload(uuid,uuid,text,timestamptz)'::regprocedure,
    'public.begin_delete_experience_source(uuid,uuid)'::regprocedure,
    'private.begin_delete_experience_source(uuid,uuid)'::regprocedure,
    'public.begin_delete_archived_source(uuid,uuid,timestamptz)'::regprocedure,
    'public.change_experience_source_relations(uuid,text,uuid,jsonb)'::regprocedure,
    'public.begin_ai_conversation_removal(uuid,uuid,text)'::regprocedure
  ] LOOP
    body:=pg_get_functiondef(routine);
    IF strpos(body,original)=0 THEN RAISE EXCEPTION 'unexpected_source_lock: %',routine; END IF;
    replacement:='';
    IF routine='public.reserve_experience_source(uuid,uuid,uuid,text,text,text,text,boolean,uuid,text,timestamptz,boolean)'::regprocedure THEN
      replacement:=$reserve$
        if p_conversation is not null then
          perform 1 from public.ai_conversations where id=p_conversation and user_id=p_owner
            and removal_stamp is null for share;
          if not found then raise exception 'target_not_found'; end if;
        end if;
        perform pg_advisory_xact_lock(hashtextextended(p_operation::text, 1));
        if p_source is null then
          perform pg_advisory_xact_lock(hashtextextended(
            jsonb_build_array(p_owner,p_conversation,p_kind,p_name,p_hash,p_has_file)::text, 2));
        end if;
        perform 1 from public.experience_sources s join public.experience_source_operations o
          on o.source_id=s.id and o.owner_id=s.owner_id
          where o.owner_id=p_owner and o.operation_id=p_operation for update of s;
      $reserve$;
    ELSIF routine IN ('public.finish_experience_source(uuid,uuid,jsonb)'::regprocedure,
        'public.fail_experience_source_upload(uuid,uuid,text,timestamptz)'::regprocedure) THEN
      -- 相同原件可有多份操作回执。先锁这一份资料，当前请求才能结算其它回执。
      replacement:=$finish$
        perform 1 from public.experience_sources s join public.experience_source_operations o
          on o.source_id=s.id and o.owner_id=s.owner_id
          where o.owner_id=p_owner and o.operation_id=p_operation for update of s;
      $finish$;
    ELSIF routine='public.change_experience_source_relations(uuid,text,uuid,jsonb)'::regprocedure THEN
      -- 同一目标的增量写互斥，防止“还没有关联”时并发插入。
      body:=replace(body,'and user_id = p_owner for share;', 'and user_id = p_owner for update;');
      body:=replace(body, 'from jsonb_array_elements(p_changes) c' || chr(10) || '  loop',
        'from jsonb_array_elements(p_changes) c order by 1' || chr(10) || '  loop');
      body:=replace(body,'    ) then' || chr(10) || '      raise exception ''source_not_found'';',
        '      for share of s' || chr(10) || '    ) then' || chr(10) || '      raise exception ''source_not_found'';');
      IF strpos(body,'for share of s')=0 THEN RAISE EXCEPTION 'unexpected_source_relations'; END IF;
    END IF;
    EXECUTE replace(body,original,replacement);
  END LOOP;
END
$migration$;

-- 重写分支时对所引用的资料和版本已有 FOR SHARE，无需和无关上传排队。
DO $migration$
DECLARE
  body text:=pg_get_functiondef('public.write_ai_message(uuid,uuid,uuid,text,jsonb,uuid,jsonb,boolean)'::regprocedure);
  old_block constant text:=$block$  if check_sources then
    perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 4141));
  end if;$block$;
BEGIN
  IF strpos(body,old_block)=0 OR strpos(body,'for share of s, v')=0 THEN
    RAISE EXCEPTION 'unexpected_message_locks';
  END IF;
  EXECUTE replace(replace(body,old_block,''),
    'where id = p_conversation_id and user_id = p_user_id for update;',
    'where id = p_conversation_id and user_id = p_user_id and removal_stamp is null for update;');
END
$migration$;

COMMIT;
