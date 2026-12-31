begin;
-- release: maintenance

-- 仅支持跨阶段拖放。历史排序值原样留存，新岗位不再分配序号。
drop trigger seed_tracker_board_rank on public.company;
drop function private.seed_tracker_board_rank();
drop index public.tracker_board_rank_order;
alter table public.company alter column board_rank drop not null;
create index tracker_board_created_order on public.company
  (user_id, status, (coalesce(archived, false)), created_at desc, id desc);

-- 卡片只需知道是否已投递；附件和投递详情在打开记录时单独按权限读取。
drop function public.get_tracker_job_page(boolean,boolean,integer,text,timestamptz,uuid,jsonb);
drop view public.tracker_job_cards;
create view public.tracker_job_cards with (security_invoker = true) as
select j.id, j.user_id, j.created_at, j.updated_at, j.company, j.company_logo,
  j.tracker_company_id, j.recruitment_batch, j.referred_from_job_id, j.position,
  j.location, j.salary, j.job_url, j.resume_id, j.status, coalesce(j.archived, false) as archived,
  j.next_action, j.next_action_date, j.focused_at, s.id is not null as has_submission, j.workflow_revision
from public.company j left join public.job_submissions s on s.job_id = j.id and s.user_id = j.user_id;

revoke all on public.tracker_job_cards from public, anon, authenticated, service_role;
grant select on public.tracker_job_cards to authenticated;

-- 看板按创建时间和编号续页，不依赖上一页末尾的岗位仍存在。
create function public.get_tracker_job_page(
  p_archived boolean, p_board boolean, p_limit integer, p_status text default null,
  p_cursor_time timestamptz default null, p_cursor_id uuid default null, p_filters jsonb default '{}'
) returns setof public.tracker_job_cards
language plpgsql stable security invoker set search_path = ''
as $$
declare v_limit integer := least(greatest(p_limit, 1), 201);
begin
  if not p_board and (p_filters ? 'sortBy' or p_filters ? 'sortDir') then
    return query select c.* from public.tracker_job_cards c
    where c.user_id = (select auth.uid()) and c.archived = p_archived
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
    where c.user_id = (select auth.uid()) and c.archived = p_archived
      and private.tracker_matches_search(c.company,c.position,c.location,c.salary,c.tracker_company_id,c.focused_at,p_filters)
      and private.tracker_matches_stage(c.status,c.archived,c.next_action_date,c.updated_at,p_filters)
      and (p_cursor_id is null or (coalesce(c.updated_at, 'infinity'), c.id) < (coalesce(p_cursor_time, 'infinity'), p_cursor_id))
    order by c.updated_at desc nulls first, c.id desc limit v_limit;
    return;
  end if;

  return query select page.*
  from unnest(case when p_status is null then array['saved','applied','assessment','screen','written','interview','offer','rejected'] else array[p_status] end) as lane(status)
  cross join lateral (
    select c.* from public.tracker_job_cards c
    where c.user_id = (select auth.uid()) and c.archived = p_archived and c.status = lane.status
      and private.tracker_matches_search(c.company,c.position,c.location,c.salary,c.tracker_company_id,c.focused_at,p_filters)
      and private.tracker_matches_stage(c.status,c.archived,c.next_action_date,c.updated_at,p_filters)
      and (p_cursor_id is null or (coalesce(c.created_at, 'infinity'), c.id) < (coalesce(p_cursor_time, 'infinity'), p_cursor_id))
    order by c.created_at desc nulls first, c.id desc limit v_limit
  ) page;
end;
$$;

revoke all on function public.get_tracker_job_page(boolean,boolean,integer,text,timestamptz,uuid,jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.get_tracker_job_page(boolean,boolean,integer,text,timestamptz,uuid,jsonb) to authenticated;

commit;
