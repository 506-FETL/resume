begin;

-- 原值和修改通过请求体传入，避免把名称、描述或投递资料放进查询 URL。
-- 只比较用户主动修改的字段。回执丢失后重发相同结果，不重复刷新时间戳。
create function public.edit_resume_library_metadata(
  p_resume_id uuid, p_original jsonb, p_changes jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  saved jsonb;
  field text;
begin
  if jsonb_typeof(p_original) is distinct from 'object'
     or jsonb_typeof(p_changes) is distinct from 'object'
     or p_changes = '{}' or p_changes - array['display_name','description'] <> '{}' then
    raise exception 'invalid_metadata' using errcode = '22023';
  end if;

  select jsonb_build_object('display_name', display_name, 'description', description, 'updated_at', updated_at)
  into saved from public.resume_config
  where resume_id = p_resume_id and user_id = auth.uid()
    and (parent_resume_id is null or private.current_user_owns_resume(parent_resume_id))
  for update;
  if not found then raise exception 'metadata_unavailable' using errcode = 'PS409'; end if;

  for field in select jsonb_object_keys(p_changes) loop
    if not (p_original ? field) or jsonb_typeof(p_changes -> field) not in ('string','null') then
      raise exception 'invalid_metadata' using errcode = '22023';
    end if;
    if coalesce(saved ->> field, '') not in (
      coalesce(p_original ->> field, ''), coalesce(p_changes ->> field, '')
    ) then raise exception 'metadata_conflict' using errcode = 'PS409'; end if;
  end loop;
  if saved @> p_changes then return saved; end if;

  update public.resume_config set
    display_name = case when p_changes ? 'display_name' then p_changes ->> 'display_name' else display_name end,
    description = case when p_changes ? 'description' then p_changes ->> 'description' else description end
  where resume_id = p_resume_id and user_id = auth.uid()
  returning jsonb_build_object('display_name', display_name, 'description', description, 'updated_at', updated_at) into strict saved;
  return saved;
end;
$$;

create function public.edit_resume_version_metadata(
  p_resume_id uuid, p_version_id bigint, p_original jsonb, p_changes jsonb
) returns setof public.resume_config_versions
language plpgsql security definer set search_path = '' as $$
declare
  saved jsonb;
  field text;
  changed boolean := false;
begin
  if jsonb_typeof(p_original) is distinct from 'object'
     or jsonb_typeof(p_changes) is distinct from 'object'
     or p_changes = '{}' or p_changes - array[
       'version_name','milestone_name','description','tags','company_id','submitted_at'
     ] <> '{}' then
    raise exception 'invalid_metadata' using errcode = '22023';
  end if;

  if not private.current_user_owns_resume(p_resume_id) then
    raise exception 'metadata_unavailable' using errcode = 'PS409';
  end if;
  select jsonb_build_object('version_name', version_name, 'milestone_name', milestone_name,
    'description', description, 'tags', tags, 'company_id', company_id, 'submitted_at', submitted_at)
  into saved from public.resume_config_versions
  where id = p_version_id and resume_id = p_resume_id and user_id = auth.uid() and status = 'frozen'
  for update;
  if not found then raise exception 'metadata_unavailable' using errcode = 'PS409'; end if;

  for field in select jsonb_object_keys(p_changes) loop
    if not (p_original ? field)
       or (field = 'tags' and jsonb_typeof(p_changes -> field) <> 'array')
       or (field <> 'tags' and jsonb_typeof(p_changes -> field) not in ('string','null')) then
      raise exception 'invalid_metadata' using errcode = '22023';
    end if;
    if saved -> field is distinct from p_changes -> field then
      if saved -> field is distinct from p_original -> field then
        raise exception 'metadata_conflict' using errcode = 'PS409';
      end if;
      changed := true;
    end if;
  end loop;

  if changed then
    -- 历史记录允许选择本人的任一岗位，不要求该岗位当前仍绑定这份简历。
    if p_changes ->> 'company_id' is not null and not exists (
      select 1 from public.company
      where id = (p_changes ->> 'company_id')::uuid and user_id = auth.uid()
    ) then raise exception 'metadata_unavailable' using errcode = 'PS409'; end if;

    update public.resume_config_versions set
      version_name = case when p_changes ? 'version_name' then p_changes ->> 'version_name' else version_name end,
      milestone_name = case when p_changes ? 'milestone_name' then p_changes ->> 'milestone_name' else milestone_name end,
      description = case when p_changes ? 'description' then p_changes ->> 'description' else description end,
      tags = coalesce(p_changes -> 'tags', tags),
      company_id = case when p_changes ? 'company_id' then (p_changes ->> 'company_id')::uuid else company_id end,
      submitted_at = case when p_changes ? 'submitted_at' then (p_changes ->> 'submitted_at')::date else submitted_at end
    where id = p_version_id and resume_id = p_resume_id and user_id = auth.uid() and status = 'frozen';
    if not found then raise exception 'metadata_unavailable' using errcode = 'PS409'; end if;
  end if;

  return query select * from public.resume_config_versions
  where id = p_version_id and resume_id = p_resume_id and user_id = auth.uid() and status = 'frozen';
end;
$$;

revoke all on function public.edit_resume_library_metadata(uuid,jsonb,jsonb),
  public.edit_resume_version_metadata(uuid,bigint,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.edit_resume_library_metadata(uuid,jsonb,jsonb),
  public.edit_resume_version_metadata(uuid,bigint,jsonb,jsonb) to authenticated;

-- 派生任务失败和重启原本也会更新说明，必须保留状态和修订两个前置条件。
create function public.transition_resume_variant(
  p_resume_id uuid, p_revision timestamptz, p_status text,
  p_description text, p_metadata jsonb
) returns setof public.resume_config
language plpgsql security definer set search_path = '' as $$
begin
  if p_status is null or p_status not in ('failed','generating')
     or (p_status = 'generating' and jsonb_typeof(p_metadata) is distinct from 'object') then
    raise exception 'invalid_variant_transition' using errcode = '22023';
  end if;

  return query
  update public.resume_config set
    derived_status = p_status,
    derived_metadata = case when p_status = 'generating' then p_metadata else derived_metadata end,
    description = p_description
  where user_id = auth.uid() and resume_id = p_resume_id and updated_at = p_revision
    and private.current_user_owns_resume(parent_resume_id)
    and derived_status = case when p_status = 'generating' then 'failed' else 'generating' end
  returning *;
end;
$$;
revoke all on function public.transition_resume_variant(uuid,timestamptz,text,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.transition_resume_variant(uuid,timestamptz,text,text,jsonb) to authenticated;

-- 旧页面不能再用整份表单覆盖元数据。按现行表结构保留其余列的更新及锁定读权限，
-- 其中包括正文事务、模板修补和派生稿完成时实际写入的字段。
do $$
declare
  target regclass;
  columns_to_keep text;
begin
  foreach target in array array['public.resume_config'::regclass, 'public.resume_config_versions'::regclass] loop
    select string_agg(quote_ident(attname), ', ' order by attnum) into columns_to_keep
    from pg_catalog.pg_attribute
    where attrelid = target and attnum > 0 and not attisdropped
      and attname::text <> all (case when target = 'public.resume_config'::regclass
        then array['display_name','description']
        else array['version_name','description','milestone_name','tags','company_id','submitted_at'] end);
    execute format('revoke update on %s from public, anon, authenticated', target);
    execute format('grant update (%s) on %s to authenticated', columns_to_keep, target);
  end loop;
end;
$$;

commit;
