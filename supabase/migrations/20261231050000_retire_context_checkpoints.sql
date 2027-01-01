begin;
-- release: maintenance

-- 只移除可重新生成的摘要缓存，历史消息保持不变。
drop trigger invalidate_ai_context_after_message_change on public.ai_messages;
drop function public.invalidate_ai_context_checkpoint();
drop table public.ai_context_checkpoints;

commit;
