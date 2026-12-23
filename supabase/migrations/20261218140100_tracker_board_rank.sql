begin;

-- 通过 PostgREST 读写文本，避免 JS 浮点数舍入后把两个相邻位置当成同一个。
alter table public.company add column board_rank text collate "C"
  check (board_rank ~ '^[1-9][0-9]{15}([.][0-9]+)?$');
alter table public.company disable trigger update_company_updated_at;

-- 十六位正整数加任意精度小数，文本序与数值序一致，RLS 下可直接按游标走索引。
-- 每账户从中间起排，列首、列尾各有约四万亿次连续移动的空间。
with positions as (
  select id, row_number() over (
    partition by user_id order by created_at asc nulls last, id
  ) as seq
  from public.company
)
update public.company j set board_rank = (5000000000000000 + p.seq * 1024)::text
from positions p where j.id = p.id;

alter table public.company enable trigger update_company_updated_at;
alter table public.company alter column board_rank set not null;
grant select(board_rank) on public.company to authenticated;

create index tracker_board_rank_order on public.company
  (user_id, status, archived, board_rank desc, id desc);

create or replace function public.update_company_business_updated_at() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  excluded text[] := array['focused_at', 'board_rank', 'updated_at'];
begin
  if (new.focused_at is distinct from old.focused_at or new.board_rank is distinct from old.board_rank)
    and (to_jsonb(new) - excluded) is not distinct from (to_jsonb(old) - excluded) then
    new.updated_at := old.updated_at;
  else
    new.updated_at := now();
  end if;
  return new;
end;
$$;

-- 新增放在列首。通过抽屉改阶段或归档时保留原顺序值，只有目标列重号才换位。
create function private.seed_tracker_board_rank() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  first_rank numeric;
begin
  if tg_op = 'UPDATE' and new.status = old.status and new.archived = old.archived then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text || ':' || new.status, 861));
  if tg_op = 'UPDATE' and not exists (
    select 1 from public.company j
    where j.user_id = new.user_id and j.archived = new.archived
      and j.status = new.status and j.id <> new.id and j.board_rank = new.board_rank
  ) then
    return new;
  end if;

  select j.board_rank::numeric into first_rank from public.company j
  where j.user_id = new.user_id and j.archived = new.archived
    and j.status = new.status and j.id <> new.id
  order by j.board_rank desc, j.id desc limit 1;

  new.board_rank := trim_scale(coalesce(first_rank + 1024, 5000000000000000))::text;
  return new;
end;
$$;
revoke all on function private.seed_tracker_board_rank() from public, anon, authenticated, service_role;
create trigger seed_tracker_board_rank before insert or update of status, archived on public.company
for each row execute function private.seed_tracker_board_rank();

-- 调用方先校验账户并锁定原岗位。事务内按目标列串行分配位置，不锁整列。
create function private.tracker_board_rank(
  p_job public.company, p_target text, p_placement jsonb
) returns text language plpgsql security invoker set search_path = '' as $$
declare
  v_before uuid := (p_placement->>'beforeId')::uuid;
  v_after uuid := (p_placement->>'afterId')::uuid;
  v_upper numeric;
  v_lower numeric;
  v_rank numeric;
begin
  if p_target is null or jsonb_typeof(p_placement) is distinct from 'object'
    or v_before = p_job.id or v_after = p_job.id or v_before = v_after then
    raise exception 'invalid_board_placement' using errcode = '22023';
  end if;
  if p_job.status is distinct from p_placement->>'source'
    or p_job.board_rank is distinct from p_placement->>'expectedRank'
    or (p_target <> p_job.status and p_placement->>'expectedUpdatedAt' is not null
      and p_job.updated_at is distinct from (p_placement->>'expectedUpdatedAt')::timestamptz) then
    raise exception 'tracker_board_conflict' using errcode = '40001';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_job.user_id::text || ':' || p_target, 861));
  if v_before is not null then
    select j.board_rank::numeric into v_lower from public.company j
    where j.id = v_before and j.user_id = p_job.user_id and j.status = p_target
      and j.archived = p_job.archived;
    if not found then raise exception 'tracker_board_conflict' using errcode = '40001'; end if;
  end if;
  if v_after is not null then
    select j.board_rank::numeric into v_upper from public.company j
    where j.id = v_after and j.user_id = p_job.user_id and j.status = p_target
      and j.archived = p_job.archived;
    if not found or v_upper <= v_lower then
      raise exception 'tracker_board_conflict' using errcode = '40001';
    end if;
  end if;

  -- 两个可见锚点之间可能有隐藏职位。优先紧邻下一张，页尾紧邻上一张。
  if v_before is not null then
    select j.board_rank::numeric into v_upper from public.company j
    where j.user_id = p_job.user_id and j.archived = p_job.archived
      and j.status = p_target and j.id <> p_job.id and j.board_rank > v_lower::text
    order by j.board_rank, j.id limit 1;
  else
    select j.board_rank::numeric into v_lower from public.company j
    where j.user_id = p_job.user_id and j.archived = p_job.archived
      and j.status = p_target and j.id <> p_job.id
      and j.board_rank < coalesce(v_upper::text, '~')
    order by j.board_rank desc, j.id desc limit 1;
  end if;

  -- 乘以 0.5 保留精确小数，除法会在连续插入时舍入到相邻值。
  v_rank := coalesce((v_upper + v_lower) * 0.5, v_lower + 1024,
    v_upper - 1024, p_job.board_rank::numeric);
  return trim_scale(v_rank)::text;
end;
$$;
revoke all on function private.tracker_board_rank(public.company,text,jsonb)
  from public, anon, authenticated, service_role;

-- 原有 RPC 仍处理阶段、轮次、活动与投递约束。拖动时在同一行更新里写入排序值。
create or replace function public.transition_tracker_process(p_job_id uuid, p_patch jsonb)
returns public.company language plpgsql security definer set search_path = '' as $$
declare
  v_row public.company%rowtype;
  v_target text := p_patch->>'status';
  v_rank text;
begin
  select * into v_row from public.company where id=p_job_id and user_id=auth.uid();
  if not found then raise exception 'job_not_found' using errcode='42501'; end if;
  perform 1 from public.tracker_companies where id=v_row.tracker_company_id for update;
  select * into v_row from public.company where id=p_job_id and user_id=auth.uid() for update;
  if not found then raise exception 'job_not_found' using errcode='42501'; end if;
  if v_row.status='rejected' and v_target in ('applied','assessment','screen','written','interview') then
    raise exception 'reopen_required' using errcode='P0001';
  end if;
  if v_target is null or jsonb_typeof(p_patch->'stage_details') is distinct from 'array'
    or jsonb_typeof(p_patch->'interview_sub_stages') is distinct from 'array' or jsonb_typeof(p_patch->'activities') is distinct from 'array' then
    raise exception 'invalid_transition' using errcode='22023';
  end if;

  if p_patch ? 'boardPlacement' then
    v_rank := private.tracker_board_rank(v_row, v_target, p_patch->'boardPlacement');
  end if;
  update public.company set status=v_target,stage_details=p_patch->'stage_details',
    interview_sub_stages=p_patch->'interview_sub_stages',activities=p_patch->'activities',
    next_action=case when p_patch?'next_action' then p_patch->>'next_action' else next_action end,
    next_action_date=case when p_patch?'next_action_date' then (p_patch->>'next_action_date')::date else next_action_date end,
    board_rank=coalesce(v_rank, board_rank), updated_at=now() where id=p_job_id returning * into v_row;
  return v_row;
end;
$$;

create function public.move_tracker_job(
  p_job_id uuid, p_target text, p_placement jsonb, p_patch jsonb default null
) returns public.company language plpgsql security definer set search_path = '' as $$
declare
  v_row public.company%rowtype;
  v_rank text;
begin
  if p_target is distinct from p_placement->>'source' then
    if p_patch->>'status' is distinct from p_target or p_target is null then
      raise exception 'invalid_board_placement' using errcode = '22023';
    end if;
    return public.transition_tracker_process(p_job_id,
      p_patch || jsonb_build_object('boardPlacement', p_placement));
  end if;

  if p_patch is not null then
    raise exception 'invalid_board_placement' using errcode = '22023';
  end if;
  select * into v_row from public.company where id=p_job_id and user_id=auth.uid() for update;
  if not found then raise exception 'job_not_found' using errcode='42501'; end if;
  v_rank := private.tracker_board_rank(v_row, p_target, p_placement);
  if v_row.board_rank <> v_rank then
    update public.company set board_rank=v_rank where id=p_job_id returning * into v_row;
  end if;
  return v_row;
end;
$$;
revoke all on function public.move_tracker_job(uuid,text,jsonb,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.move_tracker_job(uuid,text,jsonb,jsonb) to authenticated;

create or replace view public.tracker_job_cards with (security_invoker = true) as
select j.id, j.user_id, j.created_at, j.updated_at, j.company, j.company_logo,
  j.tracker_company_id, j.recruitment_batch, j.referred_from_job_id, j.position,
  j.location, j.salary, j.job_url, j.resume_id, j.status, j.archived,
  j.next_action, j.next_action_date, j.focused_at,
  facts.has_primary as has_submission, facts.unresolved as unresolved_submissions,
  j.board_rank
from public.company j
cross join lateral (
  select coalesce(bool_or(s.is_primary), false) as has_primary,
    count(*) > 0 and not bool_or(s.is_primary) as unresolved
  from public.job_submissions s where s.job_id = j.id and s.user_id = j.user_id
) facts;

create or replace function public.get_tracker_job_page(
  p_archived boolean, p_board boolean, p_limit integer, p_status text default null,
  p_cursor_time timestamptz default null, p_cursor_id uuid default null, p_filters jsonb default '{}'
) returns setof public.tracker_job_cards
language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_limit integer := least(greatest(p_limit, 1), 201);
  v_rank text := p_filters->>'cursorRank';
begin
  if not p_board and (p_filters ? 'sortBy' or p_filters ? 'sortDir') then
    return query select c.* from public.tracker_job_cards c
    where c.user_id = (select auth.uid()) and coalesce(c.archived, false) = p_archived
      and private.tracker_matches_search(c.company,c.position,c.location,c.salary,c.tracker_company_id,c.focused_at,p_filters)
      and private.tracker_matches_stage(c.status,c.archived,c.next_action_date,c.updated_at,p_filters)
      and (p_cursor_id is null or
        (private.tracker_sort_value(c.updated_at,c.created_at,c.status,p_filters),coalesce(c.created_at,'infinity'),c.id)
        < (private.tracker_sort_value(p_cursor_time,(p_filters->>'cursorCreated')::timestamptz,p_filters->>'cursorStatus',p_filters),coalesce((p_filters->>'cursorCreated')::timestamptz,'infinity'),p_cursor_id))
    order by private.tracker_sort_value(c.updated_at,c.created_at,c.status,p_filters) desc,c.created_at desc nulls first,c.id desc limit v_limit;
    return;
  end if;

  if not p_board then
    return query select c.* from public.tracker_job_cards c
    where c.user_id = (select auth.uid()) and coalesce(c.archived, false) = p_archived
      and private.tracker_matches_search(c.company,c.position,c.location,c.salary,c.tracker_company_id,c.focused_at,p_filters)
      and private.tracker_matches_stage(c.status,c.archived,c.next_action_date,c.updated_at,p_filters)
      and (p_cursor_id is null or (coalesce(c.updated_at, 'infinity'), c.id) < (coalesce(p_cursor_time, 'infinity'), p_cursor_id))
    order by c.updated_at desc nulls first, c.id desc limit v_limit;
    return;
  end if;

  -- 旧客户端未带 cursorRank 时，仍可按最后一张卡的服务器位置接续。
  if p_cursor_id is not null and v_rank is null then
    select board_rank into v_rank from public.company
    where user_id = (select auth.uid()) and id = p_cursor_id;
  end if;

  return query select page.*
  from unnest(case when p_status is null then array['saved','applied','assessment','screen','written','interview','offer','rejected'] else array[p_status] end) as lane(status)
  cross join lateral (
    select c.* from public.tracker_job_cards c
    where c.user_id = (select auth.uid()) and c.archived = p_archived and c.status = lane.status
      and private.tracker_matches_search(c.company,c.position,c.location,c.salary,c.tracker_company_id,c.focused_at,p_filters)
      and private.tracker_matches_stage(c.status,c.archived,c.next_action_date,c.updated_at,p_filters)
      and (c.board_rank, c.id) < (coalesce(v_rank, '~'), p_cursor_id)
    order by c.board_rank desc, c.id desc limit v_limit
  ) page;
end;
$$;

commit;
