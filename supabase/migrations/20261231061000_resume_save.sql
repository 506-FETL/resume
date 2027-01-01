begin;
-- release: maintenance

-- save_resume_document 在写入前已经依次锁定本人配置和文档并核对 heads。
do $migration$
declare
  source text := pg_get_functiondef('public.save_resume_document(uuid,uuid,jsonb,jsonb,text[],timestamptz)'::regprocedure);
  revised text := replace(source, $old$metadata = EXCLUDED.metadata
    WHERE d.user_id = p_user_id AND d.heads IS NOT DISTINCT FROM p_expected_heads;

    IF NOT FOUND THEN
      RAISE EXCEPTION '简历已更新，请重新加载' USING ERRCODE = '40001';
    END IF;$old$, 'metadata = EXCLUDED.metadata;');
begin
  if revised = source then raise exception 'unexpected_save_resume_document'; end if;
  execute replace(revised, 'INSERT INTO public.automerge_documents AS d', 'INSERT INTO public.automerge_documents');
end;
$migration$;

commit;
