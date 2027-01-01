begin;
-- release: maintenance
-- 两种免费识别共用准入逻辑，额度、结果按用途分开。保留当天计数和未过期的成功结果。
create table public.recognition_daily_attempts (
  kind text not null,day date not null,scope text not null,attempts integer not null,
  primary key(kind,day,scope)
);
create table public.recognition_cache (
  kind text not null,user_id uuid not null references auth.users(id) on delete cascade,
  content_hash text not null,version smallint not null,mapping jsonb not null,
  expires_at timestamptz not null, primary key(kind,user_id,content_hash,version)
);
create index recognition_expiry on public.recognition_cache(expires_at);
alter table public.recognition_daily_attempts enable row level security;
alter table public.recognition_cache enable row level security;
revoke all on public.recognition_daily_attempts,public.recognition_cache from public,anon,authenticated;
grant select,insert,update,delete on public.recognition_daily_attempts,public.recognition_cache to service_role;

insert into public.recognition_daily_attempts
  select 'resume',day,scope,attempts from public.resume_import_daily_attempts
  union all select 'job',day,scope,attempts from public.job_profile_daily_attempts;
insert into public.recognition_cache
  select 'resume',user_id,content_hash,version,mapping,expires_at from public.resume_import_requests where mapping is not null and expires_at>now()
  union all select 'job',user_id,content_hash,version,mapping,expires_at from public.job_profile_requests where mapping is not null and expires_at>now();

create function public.reserve_recognition(p_kind text,p_user_id uuid,p_content_hash text,p_version smallint,
  p_user_daily_limit int default 10,p_global_daily_limit int default 1000)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  cached jsonb;
  today date := (now() at time zone 'UTC')::date;
begin
  if p_kind not in ('job','resume') or p_user_id is null then raise exception 'invalid_request'; end if;
  select mapping into cached from public.recognition_cache where kind=p_kind and user_id=p_user_id
    and content_hash=p_content_hash and version=p_version and expires_at>now();
  if found then return jsonb_build_object('state','cached','mapping',cached); end if;
  if not (coalesce(p_user_daily_limit,0)>0 and coalesce(p_global_daily_limit,0)>0) then
    return jsonb_build_object('state','rate_limited');
  end if;

  insert into public.recognition_daily_attempts as d values(p_kind,today,'user:'||p_user_id,1)
    on conflict(kind,day,scope) do update set attempts=d.attempts+1 where d.attempts<p_user_daily_limit;
  if not found then return jsonb_build_object('state','rate_limited'); end if;
  insert into public.recognition_daily_attempts as d values(p_kind,today,'global',1)
    on conflict(kind,day,scope) do update set attempts=d.attempts+1 where d.attempts<p_global_daily_limit;
  -- 达到全站上限时回滚本次个人计数。
  if not found then raise exception using errcode='PS429'; end if;
  return jsonb_build_object('state','reserved');
exception when sqlstate 'PS429' then return jsonb_build_object('state','rate_limited');
end;
$$;
revoke all on function public.reserve_recognition from public,anon,authenticated;
grant execute on function public.reserve_recognition to service_role;

create or replace function private.cleanup_expired_imports() returns void
language sql security invoker set search_path='' as $$
  delete from public.recognition_cache where expires_at<=now();
  delete from public.recognition_daily_attempts where day<(now() at time zone 'UTC')::date-2;
$$;

drop function public.reserve_resume_import,public.reserve_job_profile,public.finish_job_profile,public.finish_resume_import;
drop table public.resume_import_requests,public.job_profile_requests,public.resume_import_daily_attempts,public.job_profile_daily_attempts;
commit;
