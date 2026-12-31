begin;
-- release: maintenance

-- 旧页面在上次升级后仍可能创建临时稿。保留内容，停止等待已经退役的生成任务。
update public.resume_config set derived_status = 'failed' where derived_status = 'generating';
alter table public.resume_config
  drop constraint resume_config_derived_status_check,
  add constraint resume_config_derived_status_check check (derived_status in ('ready','failed'));

create or replace function private.check_resume_derivation()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if tg_op = 'INSERT' then
    if new.parent_resume_id is not null then
      perform public.assert_resume_derivation(new.parent_resume_id);
    end if;
  elsif new.derived_status is distinct from old.derived_status then
    raise exception 'invalid_variant_transition';
  elsif new.parent_resume_id is distinct from old.parent_resume_id and (
    new.parent_resume_id is not null or
    exists (select from public.resume_config where resume_id=old.parent_resume_id)
  ) then
    -- 仅允许删除父稿时由外键清空引用。
    raise exception 'variant_parent_changed';
  end if;
  return new;
end;
$$;

create or replace function public.search_resume_library_counts(p_owner_id uuid,p_query text)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'all',count(*),
    'roots',count(*) filter(where parent_resume_id is null),
    'variants',count(*) filter(where parent_resume_id is not null),
    'readyVariants',count(*) filter(where parent_resume_id is not null and derived_status='ready'),
    'pending',count(*) filter(where derived_status='failed')
  )
  from public.resume_config
  where user_id=p_owner_id and user_id=(select auth.uid()) and (
    p_query='' or strpos(lower(display_name),lower(p_query))>0 or strpos(lower(description),lower(p_query))>0
  );
$$;

create or replace function public.get_resume_library_counts(p_owner_id uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
  select public.search_resume_library_counts(p_owner_id,'');
$$;

commit;
