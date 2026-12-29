BEGIN;
-- release: maintenance

-- 已经开始清理附件的旧会话由旧入口完成，不能迁移中丢失清理标记。
DO $$
BEGIN
  IF EXISTS (SELECT FROM public.ai_conversations WHERE removal_stamp IS NOT NULL) THEN
    RAISE EXCEPTION 'unfinished_conversation_removal';
  END IF;
END;
$$;

DROP TRIGGER guard_ai_message_write ON public.ai_messages;
DROP TRIGGER guard_ai_attachment_write ON public.experience_sources;
DROP TRIGGER guard_ai_relation_write ON public.experience_source_relations;
DROP TRIGGER guard_ai_conversation_removal ON public.ai_conversations;
DROP FUNCTION private.guard_ai_conversation_child(), private.guard_ai_conversation_removal();
DROP FUNCTION public.begin_ai_conversation_removal(uuid,uuid,text);
DROP FUNCTION public.save_ai_context_checkpoint(uuid,timestamptz,boolean,jsonb,uuid,text,text,integer);

CREATE OR REPLACE FUNCTION public.inspect_ai_conversation_removal(p_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', c.id, 'userId', c.user_id, 'title', c.title,
    'messageCount', (SELECT count(*) FROM public.ai_messages WHERE conversation_id=c.id),
    'attachmentCount', (SELECT count(*) FROM public.experience_sources WHERE conversation_id=c.id AND owner_id=c.user_id)
  ) FROM public.ai_conversations c WHERE c.id=p_id AND c.user_id=auth.uid();
$$;
DROP FUNCTION private.ai_removal_preview(uuid,uuid);

-- 保留编辑、分支与摘要的原提交条件。元数据修订仅由三个实际写入会话的入口推进。
DO $migration$
DECLARE
  routine regprocedure;
  body text;
BEGIN
  FOREACH routine IN ARRAY ARRAY[
    'public.rename_ai_conversation(uuid,text,text)'::regprocedure,
    'public.finish_ai_reply(uuid,uuid,text)'::regprocedure,
    'public.bind_ai_conversation_resume(uuid,uuid,uuid)'::regprocedure,
    'public.write_ai_message(uuid,uuid,uuid,text,jsonb,uuid,jsonb,boolean)'::regprocedure,
    'public.edit_assistant_message(uuid,uuid,jsonb,jsonb)'::regprocedure,
    'public.save_ai_context_checkpoint(uuid,timestamptz,boolean,integer,bigint,uuid,text,text,integer)'::regprocedure
  ] LOOP
    body := regexp_replace(pg_get_functiondef(routine), ' and (c[.])?removal_stamp is null', '', 'gi');
    EXECUTE replace(body, 'update public.ai_conversations set',
      'update public.ai_conversations set metadata_revision = metadata_revision + 1,');
  END LOOP;
END;
$migration$;

CREATE OR REPLACE FUNCTION public.discard_empty_ai_conversation(
  p_id uuid, p_owner uuid, p_created_revision timestamptz
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_owner THEN
    RAISE EXCEPTION 'account_changed' USING ERRCODE='42501';
  END IF;
  DELETE FROM public.ai_conversations
    WHERE id=p_id AND user_id=p_owner AND updated_at=p_created_revision
      AND metadata_revision=0 AND resume_id IS NULL
      AND NOT EXISTS (SELECT FROM public.ai_messages WHERE conversation_id=p_id)
      AND NOT EXISTS (SELECT FROM public.experience_sources WHERE conversation_id=p_id)
      AND NOT EXISTS (SELECT FROM public.experience_source_relations WHERE conversation_id=p_id);
  RETURN FOUND;
END;
$$;

ALTER TABLE public.ai_conversations DROP COLUMN removal_stamp;
COMMIT;
