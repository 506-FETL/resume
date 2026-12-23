-- Storage 未启用对象版本管理时没有归档和删除标记列。保留已启用实例的两个过滤条件。
create or replace function public.validate_official_preview_cdn() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare preview jsonb;
begin
  if not new.listed then return new; end if;
  -- 同值赋值和仅调整分类/排序等写入不需要重新检查历史预览。
  if tg_op = 'UPDATE' then
    if old.listed and new.template_id is not distinct from old.template_id
      and new.current_version is not distinct from old.current_version
      and new.metadata -> 'previews' is not distinct from old.metadata -> 'previews' then
      return new;
    end if;
  end if;
  for preview in select * from jsonb_array_elements(new.metadata -> 'previews') loop
    if not exists (
      select 1 from storage.objects o
      join public.official_resume_assets a on a.content_hash = o.name
      where o.bucket_id = 'resume-template-previews'
        and o.name = preview #>> '{asset,hash}'
        and (to_jsonb(o) ->> 'archived_at') is null
        and (to_jsonb(o) ->> 'is_delete_marker')::boolean is not true
        and a.published_at is not null
        and a.mime_type = preview #>> '{asset,mimeType}'
        and a.byte_size = (preview #>> '{asset,byteLength}')::integer
        and a.width = (preview #>> '{asset,width}')::integer
        and a.height = (preview #>> '{asset,height}')::integer
        and o.metadata ->> 'size' = a.byte_size::text
        and o.metadata ->> 'mimetype' = a.mime_type
    ) then
      raise exception 'Listed preview requires an exact published asset in preview CDN' using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;
