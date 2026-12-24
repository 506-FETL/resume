begin;

-- 保留操作与版本的关联。删除历史后不再用旧请求生成新版本。
create table private.resume_version_save_receipts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  resume_id uuid not null references public.resume_config(resume_id) on delete cascade,
  command_digest bytea not null,
  frozen_id bigint not null,
  active_id bigint,
  primary key (owner_id, operation_id)
);
create index resume_version_save_resume on private.resume_version_save_receipts(resume_id);
alter table private.resume_version_save_receipts enable row level security;
revoke all on private.resume_version_save_receipts from public, anon, authenticated;

-- 快捷保存沿用旧事务切换活动版本和评论范围。普通保存不切换活动版。
create function public.save_resume_version_once(
  p_owner uuid, p_resume_id uuid, p_operation uuid, p_kind text, p_command jsonb
) returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '3s' as $$
declare
  current_row public.resume_config%rowtype;
  previous private.resume_version_save_receipts%rowtype;
  frozen public.resume_config_versions%rowtype;
  active_id bigint;
  digest bytea;
  replayed boolean;
  linked_job uuid;
begin
  if auth.uid() is null or p_owner is distinct from auth.uid() then
    raise exception 'history_owner_changed' using errcode = '42501';
  end if;
  if p_operation is null or p_kind is null or p_kind not in ('quick','manual','ai_optimize')
     or jsonb_typeof(p_command) is distinct from 'object'
     or not (p_command ? 'base_updated_at') then
    raise exception 'invalid_save' using errcode = '22023';
  end if;

  digest := sha256(convert_to(jsonb_build_array(p_kind,p_command)::text, 'UTF8'));
  select * into current_row from public.resume_config
    where user_id = p_owner and resume_id = p_resume_id
      and (parent_resume_id is null or private.current_user_owns_resume(parent_resume_id))
    for update;
  if not found then raise exception 'history_unavailable' using errcode = '42501'; end if;

  select * into previous from private.resume_version_save_receipts
    where owner_id = p_owner and operation_id = p_operation;
  replayed := found;
  if replayed then
    if previous.resume_id <> p_resume_id or previous.command_digest <> digest then
      raise exception 'save_intent_changed' using errcode = 'PS409';
    end if;
    select * into frozen from public.resume_config_versions
      where id = previous.frozen_id and status = 'frozen'
        and user_id = p_owner and resume_id = p_resume_id;
    if not found then raise exception 'saved_version_removed' using errcode = 'PS410'; end if;
    active_id := previous.active_id;
  else
    if current_row.updated_at is distinct from (p_command->>'base_updated_at')::timestamptz
       or current_row.derived_status = 'generating' then
      raise exception 'save_revision_changed' using errcode = 'PS409';
    end if;
    if p_kind = 'quick' then
      if current_row.current_version_id is distinct from (p_command->>'active_id')::bigint then
        raise exception 'active_version_changed' using errcode = 'PS409';
      end if;
      active_id := public.create_next_resume_version(p_resume_id,p_command->>'version_name');
      select * into strict frozen from public.resume_config_versions
        where user_id = p_owner and resume_id = p_resume_id and status = 'frozen'
          and id = current_row.current_version_id;
    else
      linked_job := (p_command->>'company_id')::uuid;
      if linked_job is not null and not exists (
        select 1 from public.company c where c.id = linked_job and c.user_id = p_owner
      ) then
        raise exception 'history_job_unavailable' using errcode = '42501';
      end if;
      if jsonb_typeof(p_command->'snapshot') is distinct from 'object'
         or jsonb_typeof(p_command->'tags') is distinct from 'array'
         or (p_command->>'projection_reference_date') is null
         or not isfinite((p_command->>'projection_reference_date')::date) then
        raise exception 'invalid_history_content' using errcode = '22023';
      end if;
      insert into public.resume_config_versions (
        user_id,resume_id,version_name,description,milestone_name,source_type,tags,
        snapshot,content_hash,base_updated_at,company_id,submitted_at,status,projection_reference_date
      ) values (
        p_owner,p_resume_id,p_command->>'version_name',p_command->>'description',
        p_command->>'milestone_name',p_kind,p_command->'tags',p_command->'snapshot',
        p_command->>'content_hash',current_row.updated_at,linked_job,(p_command->>'submitted_at')::date,
        'frozen',(p_command->>'projection_reference_date')::date
      ) returning * into frozen;
    end if;
    insert into private.resume_version_save_receipts(
      owner_id,operation_id,resume_id,command_digest,frozen_id,active_id
    ) values (p_owner,p_operation,p_resume_id,digest,frozen.id,active_id);
  end if;

  return jsonb_build_object('operation_id',p_operation,'resume_id',p_resume_id,'kind',p_kind,
    'replayed',replayed,'version',to_jsonb(frozen) - 'snapshot','active_id',active_id);
end;
$$;

-- 仅核对原事务，目标版本已被改名、删除或回执已读都不影响判断。
create function public.inspect_resume_restore(
  p_owner uuid, p_resume_id uuid, p_operation uuid, p_target_id bigint, p_target_no integer,
  p_target_revision timestamptz, p_expected_revision timestamptz, p_with_backup boolean
) returns boolean language plpgsql security definer set search_path = '' set lock_timeout = '3s' as $$
declare
  previous private.resume_restore_receipts%rowtype;
begin
  if auth.uid() is null or p_owner is distinct from auth.uid() then
    raise exception 'restore_owner_changed' using errcode = '42501';
  end if;
  -- 等待已发出的同一简历恢复事务完成后再查回执。
  perform 1 from public.resume_config
    where user_id = p_owner and resume_id = p_resume_id
      and (parent_resume_id is null or private.current_user_owns_resume(parent_resume_id))
    for share;
  if not found then raise exception 'restore_unavailable' using errcode = '42501'; end if;
  select * into previous from private.resume_restore_receipts
    where owner_id = p_owner and operation_id = p_operation;
  if not found then return false; end if;
  if previous.resume_id is distinct from p_resume_id or previous.target_id is distinct from p_target_id
     or previous.target_no is distinct from p_target_no or previous.target_revision is distinct from p_target_revision
     or previous.expected_revision is distinct from p_expected_revision
     or (previous.backup_id is not null) is distinct from p_with_backup then
    raise exception 'restore_intent_changed' using errcode = 'PS409';
  end if;
  return true;
end;
$$;

revoke all on function public.save_resume_version_once(uuid,uuid,uuid,text,jsonb),
  public.inspect_resume_restore(uuid,uuid,uuid,bigint,integer,timestamptz,timestamptz,boolean)
  from public, anon, authenticated;
grant execute on function public.save_resume_version_once(uuid,uuid,uuid,text,jsonb),
  public.inspect_resume_restore(uuid,uuid,uuid,bigint,integer,timestamptz,timestamptz,boolean)
  to authenticated;

commit;
