begin;
-- release: maintenance

-- 普通快照按云端修订、内容摘要和版本说明去重。切换活动版时，只在新版本记录前驱。
alter table public.resume_config_versions
  add column quick_operation_id uuid,
  add column quick_predecessor bigint,
  add column quick_intent jsonb;
create unique index version_quick_operation on public.resume_config_versions(user_id, quick_operation_id)
  where quick_operation_id is not null;

create or replace function public.save_resume_version_once(
  p_owner uuid, p_resume_id uuid, p_operation uuid, p_kind text, p_command jsonb
) returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '3s' as $$
declare
  current_row public.resume_config%rowtype;
  legacy record;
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

  -- 同一账号的旧操作号也不能被拿到其他简历上重用。旧会话退出后可一起移除只读归档。
  if p_operation is not null and to_regclass('private.retired_version_saves') is not null then
    select * into legacy from private.retired_version_saves
      where owner_id = p_owner and operation_id = p_operation;
    if found then
      if legacy.resume_id <> p_resume_id or legacy.command_digest <>
         sha256(convert_to(jsonb_build_array(p_kind,p_command)::text,'UTF8')) then
        raise exception 'save_intent_changed' using errcode = 'PS409';
      end if;
      predecessor := legacy.frozen_id;
      active_id := legacy.active_id;
      replayed := true;
    end if;
  end if;
  if not replayed and p_operation is not null then
    -- 按唯一索引的完整身份查找。名称来自最初的请求，后续重命名不能改变原请求的含义。
    select id, resume_id, quick_predecessor, quick_intent into legacy
      from public.resume_config_versions where user_id=p_owner and quick_operation_id=p_operation;
    if found then
      if p_kind <> 'quick' or legacy.resume_id <> p_resume_id or legacy.quick_intent is distinct from p_command then
        raise exception 'save_intent_changed' using errcode = 'PS409';
      end if;
      active_id := legacy.id;
      predecessor := legacy.quick_predecessor;
      replayed := true;
    end if;
  end if;
  if not replayed and (current_row.derived_status = 'generating' or
     ((p_kind <> 'quick' or p_command ? 'base_updated_at') and
       (not (p_command ? 'base_updated_at') or current_row.updated_at is distinct from
        (p_command->>'base_updated_at')::timestamptz))) then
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
    begin
      update public.resume_config_versions set quick_operation_id = p_operation,
        quick_predecessor = predecessor, quick_intent = p_command where id = active_id;
    exception when unique_violation then
      -- 两份不同简历并发使用同号时，冲突方连同刚创建的活动版一起回滚。
      raise exception 'save_intent_changed' using errcode = 'PS409';
    end;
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
       or reference_day is null or not isfinite(reference_day) then
      raise exception 'invalid_history_content' using errcode = '22023';
    end if;

    select * into frozen from public.resume_config_versions
      where resume_id = p_resume_id and user_id = p_owner and status='frozen'
        and source_type = p_kind and base_updated_at is not distinct from current_row.updated_at
        -- 旧客户端按指定的参考日期确认回包，不能将另一日的投影当作它的保存结果。
        and (p_operation is null or projection_reference_date = reference_day)
        and content_hash is not distinct from (p_command->>'content_hash')
        and version_name is not distinct from (p_command->>'version_name')
        and description is not distinct from (p_command->>'description')
        and milestone_name is not distinct from (p_command->>'milestone_name')
        and company_id is not distinct from linked_job
        and submitted_at is not distinct from (p_command->>'submitted_at')::date
        and tags = p_command->'tags' and snapshot = p_command->'snapshot'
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
    'replayed',replayed,'version',to_jsonb(frozen) - 'snapshot' - 'quick_operation_id' - 'quick_predecessor' - 'quick_intent',
    'active_id',active_id);
end;
$$;

-- 既有版本不改写时间戳。旧回执只读封存，空库无需保留旧表。
do $retire$
begin
  if exists (select 1 from private.resume_version_save_receipts) then
    alter table private.resume_version_save_receipts rename to retired_version_saves;
    revoke all on private.retired_version_saves from authenticated, anon, public, service_role;
  else
    drop table private.resume_version_save_receipts;
  end if;
end
$retire$;

commit;
