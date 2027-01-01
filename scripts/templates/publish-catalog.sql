-- 单条语句提交。只把 Base64 数据填进占位符，模板文本不参与 SQL 拼接。
do $publish$
declare
  bundle jsonb := convert_from(decode('__BUNDLE__', 'base64'), 'UTF8')::jsonb;
  entry record;
begin
  insert into public.official_resume_assets
    (content_hash, mime_type, byte_size, width, height, content_base64, published_at)
  select content_hash, mime_type, byte_size, width, height, content_base64, now()
  from jsonb_populate_recordset(null::public.official_resume_assets, bundle->'assets')
  where content_base64 is not null
  on conflict do nothing;

  if exists (
    select 1 from jsonb_populate_recordset(null::public.official_resume_assets, bundle->'assets') a
    where not exists (
      select 1 from public.official_resume_assets t
      where t.content_hash = a.content_hash and t.published_at is not null
        and (t.mime_type, t.byte_size, t.width, t.height) = (a.mime_type, a.byte_size, a.width, a.height)
    )
  ) then raise exception 'asset conflict'; end if;

  insert into public.official_resume_example_versions
    (example_id, version, content, content_hash, published_at)
  select example_id, version, content, content_hash, now()
  from jsonb_populate_recordset(null::public.official_resume_example_versions, bundle->'examples')
  on conflict do nothing;

  insert into public.official_resume_template_versions
    (template_id, version, content, content_hash, published_at)
  select template_id, version, content, content_hash, now()
  from jsonb_populate_recordset(null::public.official_resume_template_versions, bundle->'versions')
  on conflict do nothing;

  if exists (
    select 1 from jsonb_populate_recordset(null::public.official_resume_example_versions, bundle->'examples') e
    where not exists (
      select 1 from public.official_resume_example_versions t
      where (t.example_id, t.version, t.content_hash) = (e.example_id, e.version, e.content_hash)
        and t.published_at is not null
    )
  ) or exists (
    select 1 from jsonb_populate_recordset(null::public.official_resume_template_versions, bundle->'versions') v
    where not exists (
      select 1 from public.official_resume_template_versions t
      where (t.template_id, t.version, t.content_hash) = (v.template_id, v.version, v.content_hash)
        and t.published_at is not null
    )
  ) then raise exception 'version conflict'; end if;

  insert into public.official_template_card_previews
    (source_hash, card_hash, byte_size, width, height)
  select source_hash, card_hash, byte_size, width, height
  from jsonb_populate_recordset(null::public.official_template_card_previews, bundle->'cards')
  on conflict do nothing;

  if exists (
    select 1 from jsonb_populate_recordset(null::public.official_template_card_previews, bundle->'cards') c
    where not exists (
      select 1 from public.official_template_card_previews t
      where (t.source_hash, t.card_hash, t.byte_size, t.width, t.height)
          = (c.source_hash, c.card_hash, c.byte_size, c.width, c.height)
    )
  ) then raise exception 'card conflict'; end if;

  for entry in select * from jsonb_to_recordset(bundle->'catalog')
    as r(template_id text, current_version integer, metadata jsonb, sort_order integer, previous jsonb)
  loop
    if entry.previous is null then
      insert into public.official_resume_template_catalog
        (template_id, current_version, metadata, sort_order, listed)
      values (entry.template_id, entry.current_version, entry.metadata, entry.sort_order, true);
    else
      update public.official_resume_template_catalog
      set current_version = entry.current_version, metadata = entry.metadata, sort_order = entry.sort_order
      where template_id = entry.template_id and listed
        and current_version = (entry.previous->>'current_version')::integer
        and sort_order = (entry.previous->>'sort_order')::integer
        and metadata = entry.previous->'metadata';
      if not found then raise exception 'catalog conflict: %', entry.template_id; end if;
    end if;
  end loop;
end
$publish$;
