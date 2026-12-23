begin;

-- 删除历史版本不能代替用户删除分享，包括已归档、停用和过期的链接。
-- 永久删除或换版后只检查当前引用，发布批次的历史快照仍可保留。
create function public.prepare_history_version_deletion(p_version_id bigint, p_seen jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  version public.resume_config_versions%rowtype;
  resume_name text;
  events jsonb;
begin
  if actor is null then raise exception 'account_changed' using errcode = '42501'; end if;

  select * into version from public.resume_config_versions
    where id = p_version_id and user_id = actor and status = 'frozen';
  if not found then raise exception 'version_unavailable' using errcode = 'P0002'; end if;
  select display_name into resume_name from public.resume_config
    where user_id = actor and resume_id = version.resume_id;
  if not found then raise exception 'version_unavailable' using errcode = 'P0002'; end if;

  if p_seen is not null and exists (
    select 1 from jsonb_each(p_seen) field
    where to_jsonb(version) -> field.key is distinct from field.value
  ) then raise exception 'version_changed' using errcode = 'PS409'; end if;

  if exists (
    select 1 from public.resume_shares
    where version_id = p_version_id or source_version_id = p_version_id
  ) then raise exception 'version_in_use' using errcode = 'PS412'; end if;

  select coalesce(jsonb_agg(jsonb_build_array(id,next_event_seq) order by id), '[]') into events
  from public.resume_comment_scopes where version_id = p_version_id or history_version_id = p_version_id;

  return jsonb_build_object(
    'ownerId',actor, 'resumeId',version.resume_id, 'resumeName',resume_name,
    'versionId',version.id, 'versionNo',version.version_no, 'name',version.version_name,
    'revision',version.updated_at, 'events',events
  );
end;
$$;

create function public.delete_confirmed_history_version(
  p_owner uuid, p_resume_id uuid, p_version_id bigint, p_revision timestamptz, p_events jsonb
) returns bigint language plpgsql security definer set search_path = '' set lock_timeout = '3s' as $$
declare
  current_target jsonb;
begin
  if auth.uid() is null or p_owner is distinct from auth.uid() then
    raise exception 'account_changed' using errcode = '42501';
  end if;

  -- 先锁简历和版本，再核对分享与评论。删除期间无法新增指向这个版本的外键。
  perform 1 from public.resume_config
    where user_id = p_owner and resume_id = p_resume_id for update;
  if not found then raise exception 'version_unavailable' using errcode = 'P0002'; end if;

  perform 1 from public.resume_config_versions
    where id = p_version_id and resume_id = p_resume_id and user_id = p_owner
      and status = 'frozen' and updated_at = p_revision for update;
  if not found then raise exception 'version_changed' using errcode = 'PS409'; end if;

  perform 1 from public.resume_comment_scopes
    where version_id = p_version_id or history_version_id = p_version_id
    order by id for update;
  current_target := public.prepare_history_version_deletion(p_version_id, null);

  if current_target -> 'events' is distinct from p_events then
    raise exception 'comments_changed' using errcode = 'PS409';
  end if;

  delete from public.resume_config_versions
    where id = p_version_id and user_id = p_owner and resume_id = p_resume_id and status = 'frozen';
  if not found then raise exception 'version_unavailable' using errcode = 'P0002'; end if;
  return p_version_id;
end;
$$;

revoke all on function public.delete_resume_history_version_with_comments(bigint,uuid)
  from public, anon, authenticated, service_role;
revoke delete on table public.resume_config_versions from public, anon, authenticated;
revoke all on function public.prepare_history_version_deletion(bigint,jsonb),
  public.delete_confirmed_history_version(uuid,uuid,bigint,timestamptz,jsonb)
  from public, anon, authenticated;
grant execute on function public.prepare_history_version_deletion(bigint,jsonb),
  public.delete_confirmed_history_version(uuid,uuid,bigint,timestamptz,jsonb)
  to authenticated;

commit;
