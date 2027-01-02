create table public.ai_connections (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  base_url text not null,
  model text not null,
  fast_model text not null,
  active boolean not null default false,
  revision uuid not null default gen_random_uuid(),
  secret_id uuid not null unique references vault.secrets(id)
);

create index ai_connections_owner on public.ai_connections (user_id);
create unique index ai_connections_active on public.ai_connections (user_id) where active;
alter table public.ai_connections enable row level security;
revoke all on public.ai_connections from public, anon, authenticated;
grant select (id,user_id,name,base_url,model,fast_model,active,revision)
  on public.ai_connections to authenticated;
create policy ai_connections_read on public.ai_connections for select to authenticated
  using (user_id = (select auth.uid()));

-- 同时覆盖删除单条连接和账号级联删除。
create function public.clear_ai_secret() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from vault.secrets where id = old.secret_id;
  return old;
end;
$$;
revoke all on function public.clear_ai_secret() from public, anon, authenticated;
create trigger clear_ai_secret after delete on public.ai_connections
  for each row execute function public.clear_ai_secret();

-- p_id 仅供编辑时复用同一地址的密钥。推理请求只解析当前连接。
create function public.read_ai_connection(p_user_id uuid, p_id uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'revision', c.revision, 'base_url', c.base_url, 'model', c.model,
    'fast_model', c.fast_model, 'api_key', s.decrypted_secret
  )
  from public.ai_connections c
  left join vault.decrypted_secrets s on s.id = c.secret_id
  where c.user_id = p_user_id and
    case when p_id is null then c.active else c.id = p_id end;
$$;
revoke all on function public.read_ai_connection(uuid,uuid) from public, anon, authenticated;
grant execute on function public.read_ai_connection(uuid,uuid) to service_role;

create function public.write_ai_connection(
  p_user_id uuid, p_action text, p_id uuid, p_revision uuid,
  p_config jsonb default null, p_key text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  current_row public.ai_connections;
begin
  if p_action = 'save' and p_revision is null and nullif(p_key,'') is not null then
    insert into public.ai_connections (id,user_id,name,base_url,model,fast_model,secret_id)
    values (p_id,p_user_id,p_config->>'name',p_config->>'base_url',p_config->>'model',
            p_config->>'fast_model',vault.create_secret(p_key));
    return;
  end if;

  select * into current_row from public.ai_connections
    where user_id = p_user_id and id = p_id and revision = p_revision for update;
  if not found then raise exception 'connection_changed'; end if;

  case p_action
    when 'save' then
      if nullif(p_key,'') is not null then
        perform vault.update_secret(current_row.secret_id,p_key);
      elsif current_row.base_url is distinct from p_config->>'base_url' then
        raise exception 'key_required';
      end if;
      update public.ai_connections set
        name = p_config->>'name', base_url = p_config->>'base_url',
        model = p_config->>'model', fast_model = p_config->>'fast_model',
        revision = gen_random_uuid()
        where id = current_row.id;
    when 'activate' then
      update public.ai_connections set active = false where user_id = p_user_id and active;
      update public.ai_connections set active = true where id = current_row.id;
    when 'platform' then
      if not current_row.active then raise exception 'connection_changed'; end if;
      update public.ai_connections set active = false where id = current_row.id;
    when 'delete' then
      if current_row.active then raise exception 'connection_active'; end if;
      delete from public.ai_connections where id = current_row.id;
    else raise exception 'invalid_action';
  end case;
end;
$$;
revoke all on function public.write_ai_connection(uuid,text,uuid,uuid,jsonb,text) from public, anon, authenticated;
grant execute on function public.write_ai_connection(uuid,text,uuid,uuid,jsonb,text) to service_role;
