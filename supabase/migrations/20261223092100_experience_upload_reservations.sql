begin;

-- 操作号标记一次请求，内容摘要只用于首次新增时查找尚未提交的同一份资料。
-- 旧回执没有可核实的摘要，保留原对象键，不反推或合并存量。
alter table public.experience_source_operations add column initial_content_hash text;
create index experience_initial_uploads
  on public.experience_source_operations (owner_id, initial_content_hash)
  where initial_content_hash is not null and status <> 'ready';

-- 同一预约可以有多个真实上传者。只有当前领取者结束、报错或超时后，
-- 才能释放它的 pending 标记，否则原件删除可能抢在尚未开始的上传之前。
-- 调用方已持有账号锁。凭预约的原版本核实结果，期间换版也不切回旧正文。
create function private.confirm_shared_experience_upload(
  p_owner uuid, p_operation uuid, p_request_hash text
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.experience_source_operations op set
      status = 'ready', reused = true, updated_at = clock_timestamp()
    from public.experience_source_versions v
    where op.owner_id = p_owner and op.operation_id = p_operation
      and op.request_hash = p_request_hash and op.status <> 'ready'
      and v.owner_id = op.owner_id and v.source_id = op.source_id and v.id = op.version_id
      and v.content_hash = op.initial_content_hash and v.object_key is not distinct from op.object_key;
  return found;
end;
$$;

revoke all on function private.confirm_shared_experience_upload(uuid,uuid,text)
  from public, anon, authenticated, service_role;

create or replace function public.reserve_experience_source(
  p_owner uuid, p_operation uuid, p_source uuid, p_name text, p_kind text,
  p_hash text, p_request_hash text, p_has_file boolean, p_conversation uuid,
  p_expected_name text, p_expected_revision timestamptz, p_replay_only boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  op public.experience_source_operations;
  answer jsonb;
  resumed_source jsonb;
  reserved_at timestamptz;
  shared_upload public.experience_source_operations;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 4141));
  if p_replay_only is null or (p_source is null) <> (p_expected_revision is null) then
    raise exception 'operation_conflict';
  end if;

  select * into op from public.experience_source_operations
    where owner_id = p_owner and operation_id = p_operation for update;
  if found then
    if op.expected_revision is distinct from p_expected_revision
       or op.request_hash is distinct from p_request_hash
       or (p_source is not null and op.source_id <> p_source)
       or (op.initial_content_hash is not null and op.initial_content_hash is distinct from p_hash) then
      raise exception 'operation_conflict';
    end if;

    -- 删除也以五分钟内的 pending 为准。同号重放只能查结果，不能延长时限、
    -- 再次领取原件键或提前释放尚在上传的请求。别的操作已经提交时可直接读回。
    if op.status = 'pending' and op.updated_at > clock_timestamp() - interval '5 minutes' then
      select to_jsonb(s) into resumed_source from public.experience_sources s
        where s.owner_id = p_owner and s.id = op.source_id
          and s.conversation_id is not distinct from p_conversation
          and s.status = 'ready' and s.current_version_id = op.version_id;
      if found then
        return jsonb_build_object('ready', true, 'reused', true,
          'source', resumed_source, 'versionId', op.version_id);
      end if;
      return jsonb_build_object('ready', false, 'inFlight', true);
    end if;
    if op.initial_content_hash is not null and op.status <> 'ready' then
      perform private.confirm_shared_experience_upload(p_owner, p_operation, p_request_hash);
    end if;
  elsif p_replay_only then
    -- 已删除资料的回执会级联清除。重试不能利用回执缺失重新创建资料。
    raise exception 'operation_missing';
  end if;

  if p_source is null and op.operation_id is null then
    if p_expected_name is not null or p_hash is null or p_has_file is null then
      raise exception 'operation_conflict';
    end if;

    -- 同一账号、会话范围、标题、类型和内容才允许共用预约。换版永远不参与。
    select other.* into shared_upload
      from public.experience_source_operations other
      join public.experience_sources s on s.id = other.source_id and s.owner_id = other.owner_id
      where other.owner_id = p_owner and other.initial_content_hash = p_hash
        and other.status <> 'ready' and (other.object_key is not null) = p_has_file
        and s.name = p_name and s.kind = p_kind and s.conversation_id is not distinct from p_conversation
        and s.current_version_id is null and s.status in ('uploading','upload-failed')
      order by other.created_at, other.operation_id limit 1 for update of s;

    if found then
      insert into public.experience_source_operations (
        owner_id, operation_id, source_id, version_id, object_key, request_hash, initial_content_hash
      ) values (
        p_owner, p_operation, shared_upload.source_id, shared_upload.version_id,
        shared_upload.object_key, p_request_hash, p_hash
      );
    end if;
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
  if op.operation_id is null and shared_upload.operation_id is null then
    update public.experience_source_operations set
      expected_revision = p_expected_revision,
      initial_content_hash = case when p_source is null then p_hash end
      where owner_id = p_owner and operation_id = p_operation;
  end if;
  if (answer->>'ready')::boolean then return answer; end if;

  -- 保留数据库原始精度。超时重领后，旧上传者的迟到通知不能结束新上传。
  update public.experience_source_operations
    set updated_at = greatest(clock_timestamp(), op.updated_at + interval '1 microsecond')
    where owner_id = p_owner and operation_id = p_operation and status = 'pending'
    returning updated_at into strict reserved_at;
  if p_source is null then
    update public.experience_sources s set status = 'uploading', updated_at = clock_timestamp()
      where s.id = (answer->'source'->>'id')::uuid and s.owner_id = p_owner
        and s.current_version_id is null and s.status = 'upload-failed'
      returning to_jsonb(s) into resumed_source;
    if found then answer := jsonb_set(answer, '{source}', resumed_source); end if;
  end if;
  return answer || jsonb_build_object('reservedAt', reserved_at);
end;
$$;

create or replace function public.finish_experience_source(p_owner uuid, p_operation uuid, p_input jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  op public.experience_source_operations;
  receipt jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 4141));
  select * into op from public.experience_source_operations
    where owner_id = p_owner and operation_id = p_operation for update;
  if not found or op.request_hash is distinct from p_input->>'requestHash' then
    raise exception 'operation_conflict';
  end if;

  if op.initial_content_hash is not null and
      op.initial_content_hash is distinct from p_input->>'contentHash' then
    raise exception 'operation_conflict';
  end if;

  if op.status = 'ready' then
    return private.finish_experience_source(p_owner,p_operation,p_input);
  end if;
  if op.status <> 'pending' or op.updated_at is distinct from (p_input->>'reservedAt')::timestamptz then
    raise exception 'operation_pending';
  end if;

  if op.initial_content_hash is not null and
     private.confirm_shared_experience_upload(p_owner, p_operation, op.request_hash) then
    return private.finish_experience_source(p_owner,p_operation,p_input);
  end if;

  perform 1 from public.experience_sources where owner_id = p_owner and id = op.source_id
    and case when op.expected_revision is null then current_version_id is null
      and (op.initial_content_hash is null or kind = p_input->>'kind')
      else status = 'ready' and updated_at = op.expected_revision end for update;
  if not found then raise exception 'source_version_conflict'; end if;
  receipt := private.finish_experience_source(p_owner,p_operation,p_input);
  if op.initial_content_hash is not null then
    -- 之前已失败的同预约请求不再上传，现在可以安全补齐它们的回执。
    update public.experience_source_operations set
        status = 'ready', reused = true, updated_at = clock_timestamp()
      where owner_id = p_owner and source_id = op.source_id and version_id = op.version_id
        and initial_content_hash = op.initial_content_hash and status = 'failed';

    -- 首次上传的对象键可能仍由另一条请求使用，绝不交给调用方清理。
    return receipt - 'unusedObjectKey';
  end if;
  return receipt;
end;
$$;

-- 同一锁内决定失败的归属。失败通知晚于另一请求的成功时，所有回执保持 ready。
create function public.fail_experience_source_upload(
  p_owner uuid, p_operation uuid, p_request_hash text, p_reserved_at timestamptz
) returns void language plpgsql security definer set search_path = '' as $$
declare
  failed_source uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 4141));
  perform 1 from public.experience_source_operations
    where owner_id = p_owner and operation_id = p_operation and request_hash = p_request_hash
      and status = 'pending' and updated_at = p_reserved_at for update;
  if not found then return; end if;
  if private.confirm_shared_experience_upload(p_owner, p_operation, p_request_hash) then return; end if;

  update public.experience_source_operations set status = 'failed', updated_at = clock_timestamp()
    where owner_id = p_owner and operation_id = p_operation and request_hash = p_request_hash
      and status = 'pending'
    returning source_id into failed_source;
  if not found then return; end if;

  update public.experience_sources set status = 'upload-failed', updated_at = clock_timestamp()
    where owner_id = p_owner and id = failed_source and current_version_id is null and status = 'uploading'
      and not exists (
        select 1 from public.experience_source_operations
        where owner_id = p_owner and source_id = failed_source and status = 'pending'
      );
end;
$$;

revoke all on function public.fail_experience_source_upload(uuid,uuid,text,timestamptz) from public, anon, authenticated;
grant execute on function public.fail_experience_source_upload(uuid,uuid,text,timestamptz) to service_role;

commit;
