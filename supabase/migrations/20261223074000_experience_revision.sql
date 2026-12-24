begin;

-- 复用已部署的去重、块写入、改名及回执逻辑。仅允许从检查了意图的新入口调用。
alter table public.experience_source_operations add column expected_revision timestamptz;

-- 去重复用旧版本时 A → B → A 会再次出现同一版本 ID。修订对应一次实际选择。
create function private.advance_experience_revision()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;
revoke all on function private.advance_experience_revision() from public,anon,authenticated;
create trigger advance_experience_revision before update of current_version_id, name
  on public.experience_sources for each row execute function private.advance_experience_revision();

alter function public.reserve_experience_source(uuid,uuid,uuid,text,text,text,text,boolean,uuid,text)
  set schema private;
alter function public.finish_experience_source(uuid,uuid,jsonb) set schema private;
revoke all on function private.reserve_experience_source(uuid,uuid,uuid,text,text,text,text,boolean,uuid,text),
  private.finish_experience_source(uuid,uuid,jsonb) from public, anon, authenticated, service_role;

create function public.reserve_experience_source(
  p_owner uuid, p_operation uuid, p_source uuid, p_name text, p_kind text,
  p_hash text, p_request_hash text, p_has_file boolean, p_conversation uuid,
  p_expected_name text, p_expected_revision timestamptz, p_replay_only boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  op public.experience_source_operations;
  answer jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 4141));
  if p_replay_only is null or (p_source is null) <> (p_expected_revision is null) then
    raise exception 'operation_conflict';
  end if;

  select * into op from public.experience_source_operations
    where owner_id = p_owner and operation_id = p_operation for update;
  if found then
    if op.expected_revision is distinct from p_expected_revision then
      raise exception 'operation_conflict';
    end if;
  elsif p_replay_only then
    -- 已删除资料的回执会级联清除。重试不能利用回执缺失重新创建资料。
    raise exception 'operation_missing';
  end if;

  if p_source is not null and op.status is distinct from 'ready' then
    perform 1 from public.experience_sources where owner_id = p_owner
      and id = p_source and status = 'ready' and updated_at = p_expected_revision
      for update;
    if not found then raise exception 'source_version_conflict'; end if;
  end if;

  answer := private.reserve_experience_source(
    p_owner,p_operation,p_source,p_name,p_kind,p_hash,p_request_hash,p_has_file,p_conversation,p_expected_name
  );
  if op.operation_id is null and p_expected_revision is not null then
    update public.experience_source_operations set expected_revision = p_expected_revision
      where owner_id = p_owner and operation_id = p_operation;
  end if;
  return answer;
end;
$$;

create function public.finish_experience_source(p_owner uuid, p_operation uuid, p_input jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  op public.experience_source_operations;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 4141));
  select * into op from public.experience_source_operations
    where owner_id = p_owner and operation_id = p_operation for update;
  if not found or op.request_hash is distinct from p_input->>'requestHash' then
    raise exception 'operation_conflict';
  end if;

  if op.status <> 'ready' then
    perform 1 from public.experience_sources where owner_id = p_owner and id = op.source_id
      and case when op.expected_revision is null then current_version_id is null
        else status = 'ready' and updated_at = op.expected_revision end for update;
    if not found then raise exception 'source_version_conflict'; end if;
  end if;
  return private.finish_experience_source(p_owner,p_operation,p_input);
end;
$$;

alter function public.begin_delete_experience_source(uuid,uuid) set schema private;
revoke all on function private.begin_delete_experience_source(uuid,uuid) from public,anon,authenticated,service_role;

create function public.begin_delete_experience_source(p_owner uuid,p_source uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 4141));
  perform 1 from public.experience_sources where id = p_source and owner_id = p_owner
    and conversation_id is not null for update;
  if not found then raise exception 'source_not_found'; end if;
  return private.begin_delete_experience_source(p_owner,p_source);
end;
$$;

-- 资料与对话附件有不同的删除确认。删除已进入清理阶段后不再接受版本变更，
-- 重试仅继续未完成的清理。
create function public.begin_delete_archived_source(p_owner uuid,p_source uuid,p_revision timestamptz)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  source public.experience_sources;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 4141));
  select * into source from public.experience_sources where id = p_source and owner_id = p_owner
    and conversation_id is null for update;
  if not found then raise exception 'source_not_found'; end if;
  if p_revision is null or (source.status not in ('deleting','delete-failed') and
      source.updated_at is distinct from p_revision) then
    raise exception 'source_changed';
  end if;
  return private.begin_delete_experience_source(p_owner, p_source);
end;
$$;

revoke all on function public.reserve_experience_source(uuid,uuid,uuid,text,text,text,text,boolean,uuid,text,timestamptz,boolean),
  public.finish_experience_source(uuid,uuid,jsonb), public.begin_delete_experience_source(uuid,uuid), public.begin_delete_archived_source(uuid,uuid,timestamptz)
  from public, anon, authenticated;
grant execute on function public.reserve_experience_source(uuid,uuid,uuid,text,text,text,text,boolean,uuid,text,timestamptz,boolean),
  public.finish_experience_source(uuid,uuid,jsonb), public.begin_delete_experience_source(uuid,uuid), public.begin_delete_archived_source(uuid,uuid,timestamptz)
  to service_role;

commit;
