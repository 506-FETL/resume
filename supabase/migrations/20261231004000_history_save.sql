begin;
-- release: maintenance

-- 已停用的旧请求只记录操作号和摘要，不含版本正文。旧客户端的过期请求按原稿修订拒绝。
drop table if exists private.retired_version_saves;
alter table public.resume_config_versions drop column quick_intent;

create or replace function public.save_resume_version_once(
  p_owner uuid, p_resume_id uuid, p_operation uuid, p_kind text, p_command jsonb
) returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '3s' as $$
declare
  current_row public.resume_config%rowtype;
  previous record;
  frozen public.resume_config_versions%rowtype;
  active_id bigint;
  predecessor bigint;
  replayed boolean := false;
  linked_job uuid := (p_command->>'company_id')::uuid;
  reference_day date := (p_command->>'projection_reference_date')::date;
begin
  if auth.uid() is null or p_owner is distinct from auth.uid() then
    raise exception 'history_owner_changed' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('quick','manual','ai_optimize')
     or jsonb_typeof(p_command) is distinct from 'object' then
    raise exception 'invalid_save' using errcode = '22023';
  end if;
  select * into current_row from public.resume_config
    where user_id = p_owner and resume_id = p_resume_id
      and (parent_resume_id is null or private.current_user_owns_resume(parent_resume_id))
    for update;
  if not found then raise exception 'history_unavailable' using errcode = '42501'; end if;

  if p_kind = 'quick' and p_operation is not null then
    select id, resume_id, quick_predecessor into previous
      from public.resume_config_versions where user_id=p_owner and quick_operation_id=p_operation;
    if found then
      if previous.resume_id <> p_resume_id then
        raise exception 'save_intent_changed' using errcode = 'PS409';
      end if;
      active_id := previous.id;
      predecessor := previous.quick_predecessor;
      replayed := true;
    end if;
  end if;
  if not replayed and (current_row.derived_status='generating' or
    ((p_kind <> 'quick' or p_command ? 'base_updated_at') and
      current_row.updated_at is distinct from (p_command->>'base_updated_at')::timestamptz)) then
    raise exception 'save_revision_changed' using errcode = 'PS409';
  end if;
  if not replayed and p_kind = 'quick' then
    if p_operation is null or p_command - array['version_name','active_id','base_updated_at'] <> '{}'
       or jsonb_typeof(p_command->'version_name') not in ('null','string')
       or (p_command ? 'active_id') <> (p_command ? 'base_updated_at') then
      raise exception 'invalid_operation' using errcode = '22023';
    end if;
    predecessor := current_row.current_version_id;
    if p_command ? 'active_id' and predecessor is distinct from (p_command->>'active_id')::bigint then
      raise exception 'active_version_changed' using errcode = 'PS409';
    end if;
    active_id := public.create_next_resume_version(p_resume_id,p_command->>'version_name');
    update public.resume_config_versions set quick_operation_id=p_operation,
      quick_predecessor=predecessor where id=active_id;
  end if;
  if replayed or p_kind = 'quick' then
    select * into frozen from public.resume_config_versions
      where id = predecessor and status = 'frozen' and user_id = p_owner and resume_id = p_resume_id;
    if not found then raise exception 'saved_version_removed' using errcode = 'PS410'; end if;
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

    select * into frozen from public.resume_config_versions
      where resume_id = p_resume_id and user_id = p_owner and status='frozen'
        and source_type = p_kind and base_updated_at is not distinct from current_row.updated_at
        and content_hash = p_command->>'content_hash'
        and projection_reference_date=reference_day
        and version_name is not distinct from (p_command->>'version_name')
        and description is not distinct from (p_command->>'description')
        and milestone_name is not distinct from (p_command->>'milestone_name')
        and company_id is not distinct from linked_job
        and submitted_at is not distinct from (p_command->>'submitted_at')::date
        and tags = p_command->'tags'
      order by version_no desc limit 1;
    replayed := found;
    if not replayed then
      insert into public.resume_config_versions (
        user_id,resume_id,version_name,description,milestone_name,source_type,tags,
        snapshot,content_hash,base_updated_at,company_id,submitted_at,status,projection_reference_date
      ) values (
        p_owner,p_resume_id,p_command->>'version_name',p_command->>'description',
        p_command->>'milestone_name',p_kind,p_command->'tags',p_command->'snapshot',
        p_command->>'content_hash',current_row.updated_at,linked_job,(p_command->>'submitted_at')::date,
        'frozen',reference_day
      ) returning * into frozen;
    end if;
  end if;
  return jsonb_build_object('operation_id',p_operation,'resume_id',p_resume_id,'kind',p_kind,
    'replayed',replayed,'version',to_jsonb(frozen) - 'snapshot' - 'quick_operation_id' - 'quick_predecessor',
    'active_id',active_id);
end;
$$;

commit;
