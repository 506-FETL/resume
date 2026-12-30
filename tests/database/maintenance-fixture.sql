-- 专用 PostgreSQL 没有 pg_cron，记录真实迁移请求的调度变化，不执行任务。
create schema cron;
create table cron.job (
  jobid bigint generated always as identity primary key,
  jobname text unique, schedule text, command text, active boolean default true
);
create table cron.job_run_details (jobid bigint, end_time timestamptz);
create function cron.schedule(text,text,text) returns bigint language sql as $$
  insert into cron.job(jobname,schedule,command) values ($1,$2,$3) returning jobid
$$;
create function cron.unschedule(bigint) returns boolean language sql as $$
  delete from cron.job where jobid=$1 returning true
$$;
create function cron.alter_job(bigint, command text default null, active boolean default null, schedule text default null)
returns void language sql as $$
  update cron.job j set command=coalesce($2,j.command), schedule=coalesce($4,j.schedule), active=coalesce($3,j.active) where j.jobid=$1
$$;

-- 本场景只核对这三项的收权，完整函数随 Supabase 演练重建。
create function private.advance_ai_message_revision() returns trigger language plpgsql as $$begin return new; end$$;
create function private.valid_rich_field_hashes(jsonb) returns boolean language sql as $$select true$$;
create function private.apply_ats_suggestions(bigint,uuid,jsonb) returns jsonb language sql as $$select '{}'::jsonb$$;
