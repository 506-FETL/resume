begin;

-- Auth 保留资料的写入权。变更条件只用于本次提交，不进入账户元数据或资料表。
create function private.guard_profile_edit()
returns trigger language plpgsql set search_path = '' as $$
declare
  intent jsonb := new.raw_user_meta_data -> 'gresume_profile_edit';
  field text := intent ->> 'field';
  other_field text;
begin
  if intent is null then return new; end if;
  if intent ->> 'owner' is distinct from old.id::text
     or field is null or field not in ('full_name', 'avatar_url')
     or not (intent ? 'expected')
     or (old.raw_user_meta_data ->> field) is distinct from (intent ->> 'expected')
     or nullif(btrim(new.raw_user_meta_data ->> field), '') is null then
    raise exception 'profile_changed';
  end if;

  -- Auth 可带回整份元数据。修改名字时，不能同时把另一端刚换的头像改回去。
  other_field := case when field = 'avatar_url' then 'full_name' else 'avatar_url' end;
  new.raw_user_meta_data := new.raw_user_meta_data - 'gresume_profile_edit' - other_field;
  if old.raw_user_meta_data ? other_field then
    new.raw_user_meta_data := jsonb_set(new.raw_user_meta_data, array[other_field],
      old.raw_user_meta_data -> other_field);
  end if;
  return new;
end;
$$;

create function private.sync_auth_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (new.id, new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'avatar_url')
  on conflict (id) do update set
    full_name = excluded.full_name, avatar_url = excluded.avatar_url,
    updated_at = clock_timestamp()
  where (profiles.full_name, profiles.avatar_url)
    is distinct from (excluded.full_name, excluded.avatar_url);
  return new;
end;
$$;

revoke all on function private.guard_profile_edit(), private.sync_auth_profile()
  from public, anon, authenticated;
revoke insert, update, delete on public.profiles from public, anon, authenticated;

create trigger guard_profile_edit before update of raw_user_meta_data on auth.users
  for each row execute function private.guard_profile_edit();
create trigger sync_auth_profile after update of raw_user_meta_data on auth.users
  for each row when (
    (old.raw_user_meta_data ->> 'full_name') is distinct from (new.raw_user_meta_data ->> 'full_name')
    or (old.raw_user_meta_data ->> 'avatar_url') is distinct from (new.raw_user_meta_data ->> 'avatar_url')
  ) execute function private.sync_auth_profile();

-- 旧双写中断可能留下缺行或旧值。只对齐有差异的投影，不覆盖账户本身。
insert into public.profiles (id, full_name, avatar_url)
select id, raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'avatar_url'
from auth.users
on conflict (id) do update set
  full_name = excluded.full_name, avatar_url = excluded.avatar_url, updated_at = clock_timestamp()
where (profiles.full_name, profiles.avatar_url)
  is distinct from (excluded.full_name, excluded.avatar_url);

commit;
