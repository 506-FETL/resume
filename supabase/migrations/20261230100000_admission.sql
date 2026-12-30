begin;
-- release: maintenance

-- 每次实际发起识别都计入当日额度，不再按内容单独封锁失败重试。
alter table public.resume_import_requests drop column attempts;
alter table public.job_profile_requests drop column attempts;

-- 两类免费识别共用规则，保留各自的限额与缓存。只在迁移时生成 SQL。
do $install$
declare
  kind text;
begin
  foreach kind in array array['resume_import','job_profile'] loop
    execute format($ddl$
      create or replace function public.reserve_%1$s(
        p_user_id uuid, p_content_hash text, p_version smallint,
        p_user_daily_limit integer default 10, p_global_daily_limit integer default 1000
      ) returns jsonb language plpgsql security invoker set search_path='' as $$
      declare
        saved public.%1$s_requests%%rowtype;
        now_at timestamptz := clock_timestamp();
        today date := (now_at at time zone 'UTC')::date;
        account text := 'user:' || p_user_id;
        lease uuid;
      begin
        if p_user_id is null or p_content_hash is null or p_content_hash !~ '^[0-9a-f]{64}$'
           or p_version is null or p_version <= 0
           or p_user_daily_limit is null or p_user_daily_limit not between 0 and 1000000
           or p_global_daily_limit is null or p_global_daily_limit not between 0 and 1000000 then
          raise exception 'invalid import reservation';
        end if;

        -- 命中结果或已有识别正在执行时，不争用当天额度。
        select * into saved from public.%1$s_requests
        where user_id=p_user_id and content_hash=p_content_hash and version=p_version;
        if saved.lease_expires_at > now_at then
          return jsonb_build_object('state','processing');
        end if;
        if saved.status='succeeded' and saved.expires_at>now_at then
          return jsonb_build_object('state','cached','mapping',saved.mapping);
        end if;

        -- 仅未命中时锁当天额度。取得锁后重新确认同一文件是否已开始处理。
        insert into public.%1$s_daily_attempts(day,scope) values (today,'global'),(today,account)
        on conflict do nothing;
        perform 1 from public.%1$s_daily_attempts where day=today and scope='global' for update;
        now_at := clock_timestamp();
        select * into saved from public.%1$s_requests
        where user_id=p_user_id and content_hash=p_content_hash and version=p_version for update;
        if saved.lease_expires_at > now_at then
          return jsonb_build_object('state','processing');
        end if;
        if saved.status='succeeded' and saved.expires_at>now_at then
          return jsonb_build_object('state','cached','mapping',saved.mapping);
        end if;

        if exists (
          select from public.%1$s_daily_attempts where day=today
          and ((scope='global' and attempts>=p_global_daily_limit)
            or (scope=account and attempts>=p_user_daily_limit))
        ) then return jsonb_build_object('state','rate_limited'); end if;

        lease := gen_random_uuid();
        insert into public.%1$s_requests (
          user_id,content_hash,version,status,lease_id,lease_expires_at,expires_at,created_at,updated_at
        ) values (
          p_user_id,p_content_hash,p_version,'processing',lease,
          now_at+interval '60 seconds',now_at+interval '24 hours',now_at,now_at
        ) on conflict(user_id,content_hash,version) do update set
          status='processing',lease_id=lease,lease_expires_at=excluded.lease_expires_at,
          expires_at=excluded.expires_at,mapping=null,updated_at=now_at;
        update public.%1$s_daily_attempts set attempts=attempts+1 where day=today and scope in ('global',account);
        return jsonb_build_object('state','reserved','leaseId',lease);
      end;
      $$;
    $ddl$,kind);
  end loop;
end
$install$;

-- 延用原清理任务和开关。即使任务暂停，准入也会按时间忽略已过期记录。
create function private.cleanup_expired_imports() returns void
language sql security invoker set search_path='' as $$
  delete from public.resume_import_requests where ctid in (
    select ctid from public.resume_import_requests where expires_at<=now()
      and (lease_expires_at is null or lease_expires_at<=now()) limit 5000
  );
  delete from public.job_profile_requests where ctid in (
    select ctid from public.job_profile_requests where expires_at<=now()
      and (lease_expires_at is null or lease_expires_at<=now()) limit 5000
  );
  delete from public.resume_import_daily_attempts where day<(now() at time zone 'UTC')::date-2;
  delete from public.job_profile_daily_attempts where day<(now() at time zone 'UTC')::date-2;
$$;
revoke all on function private.cleanup_expired_imports() from public,anon,authenticated,service_role;
select cron.alter_job(jobid, command := 'select private.cleanup_expired_data(), private.cleanup_expired_imports();')
  from cron.job where jobname='resume-backend-transient-cleanup';
commit;
