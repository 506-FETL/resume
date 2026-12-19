begin;

-- 恢复和投递保留各自的业务事务与重试编号。首次成功时才写入已确认的落点。
create function public.reopen_tracker_job_at(
  p_job_id uuid, p_event_id uuid, p_target text, p_date date, p_reason text, p_placement jsonb
) returns public.company language plpgsql security definer set search_path = '' as $$
declare
  original public.company%rowtype;
  saved public.company%rowtype;
  next_rank text;
begin
  perform 1 from public.tracker_companies where id = (
    select tracker_company_id from public.company where id = p_job_id and user_id = auth.uid()
  ) for update;
  select * into original from public.company
    where id = p_job_id and user_id = auth.uid() for update;
  if not found then raise exception 'job_not_found' using errcode = '42501'; end if;

  saved := public.reopen_tracker_process(p_job_id, p_event_id, p_target, p_date, p_reason);
  if exists (select 1 from jsonb_array_elements(original.activities) a
    where a->>'id' = p_event_id::text and a->>'type' = 'workflow_resume') then
    return saved;
  end if;

  original.archived := saved.archived;
  next_rank := private.tracker_board_rank(original, p_target, p_placement);
  if saved.board_rank is distinct from next_rank then
    update public.company set board_rank = next_rank where id = p_job_id returning * into saved;
  end if;
  return saved;
end;
$$;
revoke all on function public.reopen_tracker_job_at(uuid,uuid,text,date,text,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.reopen_tracker_job_at(uuid,uuid,text,date,text,jsonb) to authenticated;

create function public.save_board_job_submission(
  p_user_id uuid, p_id uuid, p_job_id uuid, p_input jsonb, p_material jsonb, p_placement jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  original public.company%rowtype;
  saved jsonb;
  next_rank text;
  replay boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 718));
  perform 1 from public.tracker_companies where id = (
    select tracker_company_id from public.company where id = p_job_id and user_id = p_user_id
  ) for update;
  select * into original from public.company
    where id = p_job_id and user_id = p_user_id for update;
  if not found then raise exception 'job_not_found' using errcode = '42501'; end if;

  replay := exists(select 1 from public.job_submissions where id = p_id);
  saved := public.save_job_submission_material(p_user_id, p_id, p_job_id, p_input, p_material);
  if replay then return saved; end if;
  if original.status <> 'saved' then
    raise exception 'tracker_board_conflict' using errcode = '40001';
  end if;
  next_rank := private.tracker_board_rank(original, 'applied', p_placement);
  update public.company set board_rank = next_rank where id = p_job_id and board_rank <> next_rank;
  return saved;
end;
$$;
revoke all on function public.save_board_job_submission(uuid,uuid,uuid,jsonb,jsonb,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.save_board_job_submission(uuid,uuid,uuid,jsonb,jsonb,jsonb) to service_role;

commit;
