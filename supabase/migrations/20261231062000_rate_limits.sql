begin;
-- release: maintenance

-- 三类计数沿用原来的窗口和封禁时间，升级不清空正在生效的限制。
alter table public.resume_comment_rate_limits set schema private;
alter table private.resume_comment_rate_limits rename to resume_rate_limits;
alter index private.resume_comment_rate_limits_cleanup_idx rename to resume_rate_limits_cleanup_idx;
revoke all on private.resume_rate_limits from public, anon, authenticated, service_role;

insert into private.resume_rate_limits(bucket_key,window_seconds,window_started_at,attempt_count,blocked_until,updated_at)
select 'password:'||share_id||':'||key_hash,900,window_started_at,attempt_count,blocked_until,updated_at
from public.resume_share_rate_limits
union all
select 'owner:'||user_id,60,window_started_at,attempt_count,blocked_until,updated_at
from public.resume_share_owner_rate_limits;

create function private.consume_resume_rate_limit(
  p_key text, p_limit integer, p_window_seconds integer, p_block_seconds integer
) returns integer language plpgsql security invoker set search_path='' as $$
declare
  at_time timestamptz := clock_timestamp();
  bucket private.resume_rate_limits%rowtype;
begin
  insert into private.resume_rate_limits(bucket_key,window_seconds,window_started_at)
    values(p_key,p_window_seconds,at_time) on conflict do nothing;
  select * into bucket from private.resume_rate_limits where bucket_key=p_key for update;
  if bucket.blocked_until > at_time then
    return ceil(extract(epoch from bucket.blocked_until - at_time))::integer;
  end if;
  if bucket.window_seconds <> p_window_seconds or
     bucket.window_started_at + make_interval(secs=>p_window_seconds) <= at_time then
    bucket.window_started_at := at_time;
    bucket.attempt_count := 0;
  end if;

  bucket.attempt_count := bucket.attempt_count + 1;
  update private.resume_rate_limits
  set window_started_at=bucket.window_started_at, window_seconds=p_window_seconds,
      attempt_count=bucket.attempt_count, updated_at=at_time,
      blocked_until=case when bucket.attempt_count>p_limit then at_time + make_interval(secs=>p_block_seconds) end
  where bucket_key=p_key;
  return case when bucket.attempt_count>p_limit then p_block_seconds else 0 end;
end;
$$;
revoke all on function private.consume_resume_rate_limit(text,integer,integer,integer)
  from public, anon, authenticated, service_role;

create or replace function public.check_resume_comment_rate_limit(
  p_actor_key text,p_network_key text,p_share_id uuid,p_thread_id uuid
) returns integer language sql security definer set search_path='' as $$
  select greatest(
    private.consume_resume_rate_limit('actor:'||md5(p_actor_key),
      case when p_actor_key like 'anonymous:%' then 10 else 30 end,60,60),
    case when p_share_id is not null and p_network_key<>'' then
      private.consume_resume_rate_limit('network-share:'||p_network_key||':'||p_share_id,30,60,60) end,
    case when p_thread_id is not null then
      private.consume_resume_rate_limit('actor-thread:'||md5(p_actor_key)||':'||p_thread_id,5,10,60) end
  );
$$;

create or replace function public.consume_resume_share_password_attempt(
  p_share_id uuid,p_key_hash text,p_limit integer,p_window_seconds integer,p_block_seconds integer
) returns boolean language sql security definer set search_path='' as $$
  select private.consume_resume_rate_limit('password:'||p_share_id||':'||p_key_hash,
    p_limit,p_window_seconds,p_block_seconds)=0;
$$;

create or replace function public.clear_resume_share_password_attempts(p_share_id uuid,p_key_hash text)
returns void language sql security definer set search_path='' as $$
  delete from private.resume_rate_limits where bucket_key='password:'||p_share_id||':'||p_key_hash;
$$;

-- 仅在计算新口令摘要之前扣减。普通分享管理无需计数。
create or replace function public.consume_resume_share_owner_write(
  p_user_id uuid,p_limit integer,p_window_seconds integer,p_block_seconds integer
) returns boolean language sql security definer set search_path='' as $$
  select private.consume_resume_rate_limit('owner:'||p_user_id,p_limit,p_window_seconds,p_block_seconds)=0;
$$;

create or replace function private.cleanup_expired_data() returns void
language sql security invoker set search_path='' as $$
  delete from private.resume_rate_limits where ctid in (
    select ctid from private.resume_rate_limits
    where updated_at < now() - interval '48 hours' and (blocked_until is null or blocked_until < now())
      and window_started_at + make_interval(secs => window_seconds) < now() limit 5000
  );
  delete from public.resume_comment_collaboration_members where ctid in (
    select ctid from public.resume_comment_collaboration_members
    where expires_at < now() - interval '1 day' or revoked_at < now() - interval '1 day' limit 5000
  );
  delete from public.resume_comment_collaboration_sessions where ctid in (
    select s.ctid from public.resume_comment_collaboration_sessions s
    where (s.expires_at < now() - interval '1 day' or s.revoked_at < now() - interval '1 day')
      and not exists (select from public.resume_comment_collaboration_members m where m.session_id=s.session_id)
    limit 5000
  );
  delete from public.ai_credit_requests where ctid in (
    select ctid from public.ai_credit_requests
    where state <> 'pending' and finalized_at < now() - interval '180 days' limit 5000
  );
  delete from cron.job_run_details where ctid in (
    select ctid from cron.job_run_details where end_time < now() - interval '7 days'
      and jobid in (select jobid from cron.job where jobname in ('resume-backend-ai-reconcile',
        'resume-backend-transient-cleanup'))
    limit 5000
  );
$$;

drop function public.consume_resume_comment_rate_limit_bucket(text,integer,integer,integer);
drop table public.resume_share_rate_limits, public.resume_share_owner_rate_limits;

commit;
