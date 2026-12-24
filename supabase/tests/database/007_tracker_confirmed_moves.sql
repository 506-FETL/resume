begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(19);

select ok(
  has_function_privilege('service_role',
    'public.save_board_job_submission(uuid,uuid,uuid,jsonb,jsonb,jsonb)', 'execute')
  and not has_function_privilege('authenticated',
    'public.save_board_job_submission(uuid,uuid,uuid,jsonb,jsonb,jsonb)', 'execute')
  and not has_function_privilege('anon',
    'public.save_board_job_submission(uuid,uuid,uuid,jsonb,jsonb,jsonb)', 'execute'),
  '仅投递服务可以确认拖动时补充的投递'
);
select ok(
  has_function_privilege('authenticated',
    'public.reopen_tracker_job_at(uuid,uuid,text,date,text,jsonb)', 'execute')
  and not has_function_privilege('service_role',
    'public.reopen_tracker_job_at(uuid,uuid,text,date,text,jsonb)', 'execute')
  and not has_function_privilege('anon',
    'public.reopen_tracker_job_at(uuid,uuid,text,date,text,jsonb)', 'execute'),
  '仅登录用户可以确认恢复并指定落点'
);

create function pg_temp.key_for(n int) returns uuid language sql immutable as $$
  select ('70000000-0000-0000-0000-0000000000' || lpad(n::text, 2, '0'))::uuid
$$;

insert into auth.users(id, email) values
  (pg_temp.key_for(90), 'submission-a@example.invalid'),
  (pg_temp.key_for(91), 'submission-b@example.invalid');
insert into public.tracker_companies(id, user_id, name, process_policy)
select id, id, '示例公司', 'multiple_active' from auth.users
where id in (pg_temp.key_for(90), pg_temp.key_for(91));

insert into public.company(id, user_id, tracker_company_id, company, position, location,
  status, archived, stage_details, interview_sub_stages)
select pg_temp.key_for(n), pg_temp.key_for(u), pg_temp.key_for(u), '示例公司', n::text, '',
  case when n <= 4 then 'saved' when n in (5,8) then 'rejected' else 'interview' end, n = 5,
  case when n = 5 then '[{"stage":"rejected","source_stage":"interview","notes":"结束记录"}]'::jsonb
    else '[]'::jsonb end,
  case when n = 5 then '[{"id":"first","order":1,"label":"初面"}]'::jsonb else '[]'::jsonb end
from generate_series(1,8) n cross join lateral (select case when n = 8 then 91 else 90 end as u) owner
order by n::int;

insert into public.job_submissions(id, user_id, job_id, material_kind, is_primary, request_payload)
values (pg_temp.key_for(15), pg_temp.key_for(90), pg_temp.key_for(5), 'pending', true, '{}');

create function pg_temp.placement(n int, preceding int, following int) returns jsonb
language sql stable as $$
  select jsonb_build_object('source', j.status, 'expectedRank', j.board_rank,
    'expectedWorkflowRevision', j.workflow_revision, 'expectedArchived', j.archived,
    'expectedUpdatedAt', j.updated_at, 'afterId', pg_temp.key_for(preceding),
    'beforeId', pg_temp.key_for(following))
  from public.company j where j.id = pg_temp.key_for(n)
$$;

create function pg_temp.submit(n int, preceding int, following int) returns jsonb
language sql as $$
  select public.save_board_job_submission(pg_temp.key_for(90), pg_temp.key_for(n+10), pg_temp.key_for(n),
    '{"submittedOn":"2026-11-06","channel":"官网","expectedWorkflowRevision":0}', '{"kind":"pending"}',
    pg_temp.placement(n, preceding, following))
$$;

set local role service_role;
select throws_ok(
  $$select pg_temp.submit(8, null, null)$$,
  '42501', 'job_not_found', '服务端不能代用户向他人的职位写入投递'
);
select throws_ok(
  $$select public.save_board_job_submission(pg_temp.key_for(90), pg_temp.key_for(14), pg_temp.key_for(4),
    '{"submittedOn":"2026-11-06","channel":"官网","expectedWorkflowRevision":1}',
    '{"kind":"pending"}', pg_temp.placement(4, null, null))$$,
  'PS409', 'workflow_revision_conflict', '首次补投递必须校验原流程修订'
);
select throws_ok(
  $$select pg_temp.submit(4, null, 2)$$,
  '40001', 'tracker_board_conflict', '目标锚点已不在已投递列时拒绝落位'
);
select ok(
  (select status = 'saved' and activities = '[]' and stage_details = '[]'
    from public.company where id = pg_temp.key_for(4))
  and not exists(select 1 from public.job_submissions where job_id = pg_temp.key_for(4)),
  '落位失败后，投递凭据、阶段、活动一并回滚'
);

do $$
begin
  perform pg_temp.submit(1, null, null);
  perform pg_temp.submit(2, 1, null);
end;
$$;
select is(pg_temp.submit(3, 1, 2)->>'id', pg_temp.key_for(13)::text,
  '列中间补投递后返回真实投递编号');
select ok(
  (select array_agg(position order by board_rank desc)
    from public.company where user_id = pg_temp.key_for(90) and status = 'applied') = array['1','3','2']
  and (select is_primary and submitted_on = '2026-11-06'
    from public.job_submissions where id = pg_temp.key_for(13)),
  '主投递事实和目标顺序同时保存'
);
select is(pg_temp.submit(3, null, 1)->>'id', pg_temp.key_for(13)::text,
  '投递重试返回同一凭据');
select ok(
  (select count(*) from public.job_submissions where job_id = pg_temp.key_for(3)) = 1
  and (select workflow_revision = 1 and jsonb_array_length(activities) = 1 from public.company where id = pg_temp.key_for(3))
  and (select array_agg(position order by board_rank desc)
    from public.company where user_id = pg_temp.key_for(90) and status = 'applied') = array['1','3','2'],
  '投递重试不重复记账、追加活动或重新排位'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', pg_temp.key_for(90)::text, true);

select throws_ok(
  $$select public.reopen_tracker_job_at(pg_temp.key_for(8), pg_temp.key_for(22),
    'interview', '2026-12-01', '', pg_temp.placement(5, 7, 6))$$,
  '42501', 'job_not_found', '恢复入口验证登录用户的职位归属'
);
select throws_ok(
  $$select public.reopen_tracker_job_at(pg_temp.key_for(5), pg_temp.key_for(21),
    'interview', '2026-12-01', '', pg_temp.placement(5, 7, 6) || '{"expectedWorkflowRevision":1}'::jsonb)$$,
  'PS409', 'workflow_revision_conflict', '恢复前流程修订已变化时拒绝写入'
);
select throws_ok(
  $$select public.reopen_tracker_job_at(pg_temp.key_for(5), pg_temp.key_for(21),
    'interview', '2026-12-01', '', pg_temp.placement(5, 7, 6) || '{"expectedArchived":false}'::jsonb)$$,
  'PS409', 'workflow_revision_conflict', '恢复前归档状态已变化时拒绝写入'
);
select throws_ok(
  $$select public.reopen_tracker_job_at(pg_temp.key_for(5), pg_temp.key_for(21),
    'interview', '2026-12-01', '', pg_temp.placement(5, 7, 1))$$,
  '40001', 'tracker_board_conflict', '恢复时锚点失效会拒绝落位'
);
select ok(
  (select archived and status = 'rejected' and activities = '[]'
    and interview_sub_stages = '[{"id":"first","order":1,"label":"初面"}]'
    from public.company where id = pg_temp.key_for(5)),
  '恢复落位失败保留归档、结束阶段与原面试轮次'
);
select is((public.reopen_tracker_job_at(pg_temp.key_for(5), pg_temp.key_for(21),
    'interview', '2026-12-01', '通知补面', pg_temp.placement(5, 7, 6))).status,
  'interview', '从归档中恢复后可进入面试阶段');
select is((select array_agg(position) from public.get_tracker_job_page(false, true, 12, 'interview')),
  array['7','5','6'], '恢复后按未归档列的真实锚点插入');
select is((public.reopen_tracker_job_at(pg_temp.key_for(5), pg_temp.key_for(21),
    'interview', '2026-12-01', '通知补面', pg_temp.placement(5, null, 7))).status,
  'interview', '恢复重试返回成功状态');
select ok(
  (select workflow_revision = 1 and jsonb_array_length(activities) = 1 and jsonb_array_length(interview_sub_stages) = 2
    and interview_sub_stages->0->>'is_history' = 'true'
    and activities->0->'resume_details'->'ended_detail'->>'notes' = '结束记录'
    from public.company where id = pg_temp.key_for(5))
  and (select count(*) from public.job_submissions where job_id = pg_temp.key_for(5)) = 1
  and (select array_agg(position) from public.get_tracker_job_page(false, true, 12, 'interview'))
    = array['7','5','6'],
  '恢复重试保留历史、投递次数和首次落位，只新增一轮面试'
);

select * from finish();
rollback;
