set local timezone = 'America/New_York';

do $test$
declare
  own uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  resume uuid := gen_random_uuid();
  alt uuid := gen_random_uuid();
  job uuid := gen_random_uuid();
  days timestamptz[] := array(
    select d::timestamptz from generate_series('2026-03-02'::date,
      '2026-03-09'::date, interval '1 day') d
  );
  result jsonb;
  signature regprocedure := 'public.get_workspace_insights(uuid,date,timestamptz,date,timestamptz[],text[],text[])';
begin
  assert not has_function_privilege('anon', signature, 'execute');
  assert not has_function_privilege('service_role', signature, 'execute');
  assert (select not prosecdef and provolatile = 's' from pg_proc where oid = signature);
  assert days[8] - days[7] = interval '23 hours';

  insert into auth.users (id) values (own), (other);
  insert into public.resume_config (user_id,resume_id,display_name)
    values (own,resume,'本人'),(other,alt,'其他账户');
  insert into public.resume_config_versions (user_id,resume_id,snapshot,created_at)
    select own, resume, '{"secret":true}', days[7] from generate_series(1,6);
  insert into public.resume_config_versions (user_id,resume_id,snapshot,created_at)
    values (other,alt,'{}',days[7]);
  insert into public.company (id,user_id,company,position,location)
    values (job,own,'测试','前端','本地'),(gen_random_uuid(),other,'其他公司','后端','本地');
  insert into public.job_submissions values
    (job,own,true,'2026-03-02'),(job,own,false,'2026-03-03');
  insert into public.ats (user_id,resume_id,created_at,summary)
    select own, resume, days[1]+i*interval '1 minute', jsonb_build_object('overall_score',i)
    from generate_series(1,10) i;
  insert into public.ats (user_id,resume_id,created_at,summary)
    values (other,alt,days[6],'{"overall_score":99}');

  set local role authenticated;
  perform set_config('request.jwt.claim.sub',own::text,true);
  begin
    perform public.get_workspace_insights(other, current_date, now(), current_date, days, '{}','{}');
    raise exception '不应允许跨账户读取';
  exception when insufficient_privilege then null;
  end;

  result := public.get_workspace_insights(own, '2026-03-08', days[1], '2026-03-02', days, '{}','{}');
  assert result #> '{jobs,weeklyApplies}' = '[1,0,0,0,0,0,0]';
  assert result #>> '{jobs,total}' = '1';
  assert result->'ats' = '{"assessed_count":1,"scored_count":1,"score_sum":10,"pending_count":0}';
  assert jsonb_path_query_array(result, '$.trend[*].overall_score') = '[3,4,5,6,7,8,9,10]';
  assert result->'weeklyEdits' = '[0,0,0,0,0,0,6]';
  assert jsonb_array_length(result->'versions') = 5;
  assert result #>> '{versions,0,resume,display_name}' = '本人';
  assert not (result #> '{versions,0}' ? 'snapshot');
  assert (result #>> '{versions,0,version_no}')::int >
         (result #>> '{versions,1,version_no}')::int;

  signature := 'public.get_workspace_insights(uuid,date,timestamptz,date,timestamptz[],text[],text[],text[])';
  assert has_function_privilege('authenticated', signature, 'execute');
  assert not has_function_privilege('anon', signature, 'execute');
  assert not has_function_privilege('service_role', signature, 'execute');
  assert (select not prosecdef and provolatile = 's' from pg_proc where oid = signature);
  assert public.get_workspace_insights(own, '2026-03-08', days[1], '2026-03-02', days, '{}','{}',
    '{jobs,ats,versions,trend,weeklyEdits}') = result;
  assert public.get_workspace_insights(own, current_date, now(), current_date, null, '{}','{}','{ats}') =
    jsonb_build_object('ats', result->'ats');
  assert public.get_workspace_insights(own, current_date, now(), current_date, days, '{}','{}','{versions,weeklyEdits}') =
    jsonb_build_object('versions',result->'versions','weeklyEdits',result->'weeklyEdits');
  begin
    perform public.get_workspace_insights(other, current_date, now(), current_date, days, '{}','{}','{ats}');
    raise exception '不应允许跨账户读取';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.get_workspace_insights(own, current_date, now(), current_date, days, '{}','{}','{ats,invalid}');
    raise exception '不应允许非法统计项';
  exception when invalid_parameter_value then null;
  end;

  update public.company set interview_sub_stages = '{}' where id = job;
  result := public.get_workspace_insights(own, '2026-03-08', days[1], '2026-03-02', days, '{}','{}');
  assert result->'jobs' = 'null';
  assert result #>> '{ats,score_sum}' = '10';
  assert jsonb_array_length(result->'versions') = 5;

  reset role;
  own := gen_random_uuid();
  insert into auth.users (id) values (own);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',own::text,true);
  result := public.get_workspace_insights(own, current_date, now(), current_date, days, '{}','{}');
  assert result->'versions' = '[]' and result->'trend' = '[]';
  assert result #>> '{jobs,total}' = '0';
  assert result #> '{ats,score_sum}' = 'null';
end
$test$;
