begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(26);

select ok(
  has_function_privilege('authenticated', 'public.move_tracker_job(uuid,text,jsonb,jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.move_tracker_job(uuid,text,jsonb,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'private.tracker_board_rank(public.company,text,jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'private.transition_tracker_process(uuid,jsonb)', 'execute')
  and not has_column_privilege('authenticated', 'public.company', 'archived', 'update')
  and not has_column_privilege('authenticated', 'public.company', 'focused_at', 'update')
  and not has_column_privilege('authenticated', 'public.company', 'board_rank', 'update'),
  '只有登录用户可调用看板入口，不能直接写入位置或调用内部函数'
);

insert into auth.users(id, email) values
  ('60000000-0000-0000-0000-000000000001', 'board-a@example.invalid'),
  ('60000000-0000-0000-0000-000000000002', 'board-b@example.invalid');

insert into public.tracker_companies(id, user_id, name, process_policy)
select id, id, '示例公司', 'multiple_active' from auth.users
where id in ('60000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000002');

create function pg_temp.job_id(n int) returns uuid language sql immutable as $$
  select ('60000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid
$$;

insert into public.company(id, user_id, tracker_company_id, company, position, location,
  created_at, updated_at, status, archived, focused_at)
select pg_temp.job_id(n), pg_temp.job_id(u), pg_temp.job_id(u), '示例公司', n::text, '',
  '2025-01-01'::timestamptz + n * interval '1 day', '2025-01-01'::timestamptz,
  case when n in (16,17) then 'assessment' else 'saved' end,
  n = 18, case when n in (1,12,14) then now() end
from generate_series(1,19) n cross join lateral (select case when n = 19 then 2 else 1 end as u) owner
order by n::int;

set local role authenticated;
select set_config('request.jwt.claim.sub', pg_temp.job_id(1)::text, true);

create function pg_temp.placement(n int, preceding int, following int) returns jsonb
language sql stable as $$
  select jsonb_build_object('source', j.status, 'expectedRank', j.board_rank,
    'expectedWorkflowRevision', j.workflow_revision, 'expectedUpdatedAt', j.updated_at, 'afterId', pg_temp.job_id(preceding),
    'beforeId', pg_temp.job_id(following))
  from public.company j where j.id = pg_temp.job_id(n)
$$;

create function pg_temp.transition(source text, target text) returns jsonb language sql immutable as $$
  select jsonb_build_object('status', target, 'stage_details', '[]'::jsonb,
    'interview_sub_stages', '[]'::jsonb, 'activities', jsonb_build_array(jsonb_build_object(
      'id', 'move', 'type', 'status_change', 'from_stage', source, 'to_stage', target)))
$$;

select is(
  (select count(*) from public.get_tracker_job_page(false, true, 12)),
  14::bigint, '首屏按阶段分页，排除其他账户和已归档的职位'
);

create temporary table original on commit drop as
select * from public.company where id = pg_temp.job_id(1);

select is((public.move_tracker_job(pg_temp.job_id(1), 'saved',
  pg_temp.placement(1, 4, null))).updated_at, (select updated_at from original),
  '同列移动保留业务更新时间');

select is((select to_jsonb(j) - 'board_rank' from public.company j where id = pg_temp.job_id(1)),
  (select to_jsonb(o) - 'board_rank' from original o), '同列移动只修改排序值');

select is(
  (select array_agg(position) from public.get_tracker_job_page(false, true, 12, 'saved',
    null, pg_temp.job_id(4), jsonb_build_object('cursorRank',
      (select board_rank from public.company where id = pg_temp.job_id(4))))),
  array['1','3','2'], '第 12 张之后的插入落在未加载的第 13 张之前，续页无重漏'
);

select throws_ok(
  $$select public.move_tracker_job(pg_temp.job_id(1), 'saved',
    pg_temp.placement(1, 4, 3) || jsonb_build_object('expectedRank', (select board_rank from original)))$$,
  '40001', 'tracker_board_conflict', '旧排序版本无法覆盖最近一次移动'
);
select throws_ok(
  $$select public.move_tracker_job(pg_temp.job_id(1), 'saved', pg_temp.placement(1, null, 19))$$,
  '40001', 'tracker_board_conflict', '拒绝其他账户的锚点'
);
select throws_ok(
  $$select public.move_tracker_job(pg_temp.job_id(1), 'saved', pg_temp.placement(1, 18, null))$$,
  '40001', 'tracker_board_conflict', '拒绝不同归档范围的锚点'
);
select throws_ok(
  $$select public.move_tracker_job(pg_temp.job_id(1), 'saved', pg_temp.placement(1, 16, null))$$,
  '40001', 'tracker_board_conflict', '拒绝已经移动到其他阶段的锚点'
);
select throws_ok(
  $$select public.move_tracker_job(pg_temp.job_id(19), 'saved', pg_temp.placement(1, 4, 3))$$,
  '42501', 'job_not_found', '不能移动其他账户的职位'
);

do $$
begin
  perform public.move_tracker_job(pg_temp.job_id(1), 'saved', pg_temp.placement(1, 14, 12));
end;
$$;
select is(
  (select array_agg(position) from public.get_tracker_job_page(false, true, 5, 'saved')),
  array['15','14','13','1','12'], '两锚点中间存在隐藏记录时，插在下一张之前'
);
select is(
  (select array_agg(position) from public.get_tracker_job_page(false, true, 5, 'saved',
    p_filters => '{"focused":true}')),
  array['14','1','12'], '筛选前后的相对位置一致'
);
select is(
  (select position from public.get_tracker_job_page(false, false, 1,
    p_filters => '{"sortBy":"created","sortDir":"asc"}')),
  '1', '列表仍按创建时间排序'
);

do $$
declare
  n int;
begin
  for i in 1..72 loop
    n := 1 + (i % 2);
    perform public.move_tracker_job(pg_temp.job_id(n), 'saved', pg_temp.placement(n, 15, 14));
  end loop;
end;
$$;
select ok(
  (select array_agg(position) from public.get_tracker_job_page(false, true, 4, 'saved'))
    = array['15','2','1','14']
  and (select scale(board_rank::numeric) > 40 from public.company where id = pg_temp.job_id(1)),
  '同一间隙连续二分 72 次仍能区分相邻位置'
);

select throws_ok(
  $$select public.move_tracker_job(pg_temp.job_id(1), 'assessment',
    pg_temp.placement(1, 17, 16) || '{"expectedUpdatedAt":"2024-01-01T00:00:00Z"}'::jsonb,
    pg_temp.transition('saved', 'assessment'))$$,
  '40001', 'tracker_board_conflict', '拒绝用过期流程覆盖新版本'
);
select throws_ok(
  $$select public.move_tracker_job(pg_temp.job_id(1), 'assessment',
    pg_temp.placement(1, 17, 16) || '{"expectedWorkflowRevision":1}'::jsonb,
    pg_temp.transition('saved', 'assessment'))$$,
  'PS409', 'workflow_revision_conflict', '位置和更新时间仍相同时也需要匹配所见流程修订'
);
select throws_ok(
  $$select public.move_tracker_job(pg_temp.job_id(1), 'assessment',
    pg_temp.placement(1, 17, 16), pg_temp.transition('screen', 'assessment'))$$,
  '22023', 'invalid_transition', '状态变更事件的来源列必须与实际流程一致'
);
select throws_ok(
  $$select public.move_tracker_job(pg_temp.job_id(1), 'applied',
    pg_temp.placement(1, null, null), pg_temp.transition('saved', 'applied'))$$,
  'P0001', 'submission_required', '没有投递事实时跨列不能绕过补投递流程'
);
select is((public.move_tracker_job(pg_temp.job_id(1), 'assessment',
  pg_temp.placement(1, 17, 16), pg_temp.transition('saved', 'assessment'))).status,
  'assessment', '失败后原职位仍可按原阶段跨列移动');
select ok(
  (select array_agg(position) from public.get_tracker_job_page(false, true, 12, 'assessment'))
    = array['17','1','16']
  and (select updated_at > '2025-01-01' and workflow_revision = 1
    and activities = pg_temp.transition('saved', 'assessment')->'activities'
    from public.company where id = pg_temp.job_id(1)),
  '跨列状态、活动和位置同时写入，读回顺序正确'
);

select throws_ok(
  $$select public.move_tracker_job(pg_temp.job_id(3), 'saved', pg_temp.placement(3, 3, null))$$,
  '22023', 'invalid_board_placement', '卡片不能把自己作为落点锚点'
);
do $$
begin
  perform public.write_tracker_fields(pg_temp.job_id(3), '{"focused_at":null}',
    jsonb_build_object('focused_at', now()));
end;
$$;
select is((select updated_at from public.company where id = pg_temp.job_id(3) and focused_at is not null),
  '2025-01-01'::timestamptz, '关注仍不改变业务更新时间');

do $$
begin
  perform public.write_tracker_fields(pg_temp.job_id(3), '{"archived":false}', '{"archived":true}');
end;
$$;
select is((select count(*) from public.get_tracker_job_page(true, true, 12, 'saved')),
  2::bigint, '普通归档按确认时的原值写入');

do $$
begin
  perform public.create_tracker_process(
    '{"company":"新增公司","position":"新职位","status":"saved"}');
  perform public.create_tracker_process(
    '{"company":"筛选公司","position":"已在筛选","status":"screen"}');
end;
$$;
select is((select position from public.get_tracker_job_page(false, true, 1, 'saved')),
  '新职位', '从列头新增后出现在当前阶段首位');

-- 16 是测评列最早创建的职位，和筛选列中唯一的职位拥有相同的初始顺序值。
select is((public.write_tracker_workflow(pg_temp.job_id(16), 0,
  pg_temp.transition('assessment', 'screen'))).status, 'screen', '普通阶段变更无需提交排序字段');
select is((select count(distinct board_rank)
  from public.get_tracker_job_page(false, true, 12, 'screen')),
  2::bigint, '不同列初始顺序相同时，普通推进不会留下无法插入的重号');

select * from finish();
rollback;
