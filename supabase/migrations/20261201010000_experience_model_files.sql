-- 每个资料版本的上游文件仅服务端可见。删除版本时自动清除本地映射，上游文件按时到期。
create table public.experience_model_files (
  version_id uuid not null references public.experience_source_versions(id) on delete cascade,
  purpose text not null check (purpose in ('rich_layout_recognition', 'user_data')),
  lease_id uuid,
  lease_until timestamptz,
  file_id text,
  expires_at timestamptz,
  primary key (version_id, purpose),
  check ((lease_id is not null and lease_until is not null and file_id is null and expires_at is null)
    or (lease_id is null and lease_until is null and file_id is not null and expires_at is not null))
);

alter table public.experience_model_files enable row level security;
revoke all on table public.experience_model_files from public, anon, authenticated;
grant select, insert, update, delete on table public.experience_model_files to service_role;

create function public.claim_experience_model_file(
  p_version_id uuid, p_purpose text, p_lease_id uuid
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  item public.experience_model_files;
begin
  insert into public.experience_model_files (version_id, purpose, lease_id, lease_until)
    values (p_version_id, p_purpose, p_lease_id, now() + interval '3 minutes')
    on conflict (version_id, purpose) do update
      set lease_id = excluded.lease_id, lease_until = excluded.lease_until,
          file_id = null, expires_at = null
      where experience_model_files.expires_at <= now() + interval '2 minutes'
         or experience_model_files.lease_until <= now()
    returning * into item;
  if found then
    return jsonb_build_object('state', 'upload');
  end if;

  select * into strict item from public.experience_model_files
    where version_id = p_version_id and purpose = p_purpose;
  if item.file_id is not null then
    return jsonb_build_object('state', 'ready', 'fileId', item.file_id);
  end if;
  return jsonb_build_object('state', 'waiting');
end;
$$;

revoke all on function public.claim_experience_model_file(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.claim_experience_model_file(uuid, text, uuid) to service_role;
