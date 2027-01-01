begin;
-- release: maintenance

-- 快捷保存的操作号仍随新活动版本保留，普通保存则直接记在冻结版本上。
alter table public.resume_config_versions rename column quick_operation_id to save_operation_id;
alter index public.version_quick_operation rename to version_save_operation;

create or replace function public.save_resume_version_once(
  p_owner uuid, p_resume_id uuid, p_operation uuid, p_kind text, p_command jsonb
) returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '3s' as $$
declare
  current_row public.resume_config%rowtype;
  previous record;
  frozen public.resume_config_versions%rowtype;
  active_id bigint;
  frozen_id bigint;
  replayed boolean := false;
  linked_job uuid := (p_command->>'company_id')::uuid;
  reference_day date := (p_command->>'projection_reference_date')::date;
begin
  if auth.uid() is null or p_owner is distinct from auth.uid() then
    raise exception 'history_owner_changed' using errcode = '42501';
  end if;
  if p_operation is null or p_kind is null or p_kind not in ('quick','manual','ai_optimize')
     or jsonb_typeof(p_command) is distinct from 'object' then
    raise exception 'invalid_save' using errcode = '22023';
  end if;
  select * into current_row from public.resume_config
    where user_id = p_owner and resume_id = p_resume_id
      and (parent_resume_id is null or private.current_user_owns_resume(parent_resume_id))
    for update;
  if not found then raise exception 'history_unavailable' using errcode = '42501'; end if;

  select id, resume_id, source_type, quick_predecessor into previous
    from public.resume_config_versions where user_id=p_owner and save_operation_id=p_operation;
  replayed := found;
  if replayed then
    if previous.resume_id <> p_resume_id or
      (case when previous.quick_predecessor is null then previous.source_type else 'quick' end) <> p_kind then
      raise exception 'save_intent_changed' using errcode = 'PS409';
    end if;
    if p_kind = 'quick' then active_id := previous.id; end if;
    frozen_id := coalesce(previous.quick_predecessor, previous.id);
  elsif p_kind <> 'quick' and
    current_row.updated_at is distinct from (p_command->>'base_updated_at')::timestamptz then
    raise exception 'save_revision_changed' using errcode = 'PS409';
  elsif p_kind = 'quick' then
    frozen_id := current_row.current_version_id;
    active_id := public.create_next_resume_version(p_resume_id,p_command->>'version_name');
    update public.resume_config_versions set save_operation_id=p_operation,
      quick_predecessor=frozen_id where id=active_id;
  else
    if linked_job is not null and not exists (
      select 1 from public.company c where c.id = linked_job and c.user_id = p_owner
    ) then
      raise exception 'history_job_unavailable' using errcode = '42501';
    end if;
    if jsonb_typeof(p_command->'snapshot') is distinct from 'object'
       or jsonb_typeof(p_command->'tags') is distinct from 'array'
       or nullif(p_command->>'content_hash','') is null
       or reference_day is null or not isfinite(reference_day) then
      raise exception 'invalid_history_content' using errcode = '22023';
    end if;

    insert into public.resume_config_versions (
      user_id,resume_id,version_name,description,milestone_name,source_type,tags,
      snapshot,content_hash,base_updated_at,company_id,submitted_at,status,projection_reference_date,save_operation_id
    ) values (
      p_owner,p_resume_id,p_command->>'version_name',p_command->>'description',
      p_command->>'milestone_name',p_kind,p_command->'tags',p_command->'snapshot',
      p_command->>'content_hash',current_row.updated_at,linked_job,(p_command->>'submitted_at')::date,
      'frozen',reference_day,p_operation
    ) returning * into frozen;
  end if;
  if frozen_id is not null then
    select * into frozen from public.resume_config_versions
      where id = frozen_id and status = 'frozen' and user_id = p_owner and resume_id = p_resume_id;
    if not found then raise exception 'saved_version_removed' using errcode = 'PS410'; end if;
  end if;
  return jsonb_build_object('operation_id',p_operation,'resume_id',p_resume_id,'kind',p_kind,
    'replayed',replayed,'version',to_jsonb(frozen) - 'snapshot' - 'save_operation_id' - 'quick_predecessor' - 'restore_operation_id',
    'active_id',active_id);
end;
$$;

commit;
