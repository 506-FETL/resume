-- 近期简历独立读取。统计共用一次连接，单项数据异常用 null 表示，空结果仍返回零或数组。
create function public.get_workspace_insights(
  p_owner_id uuid, p_today date, p_stale_before timestamptz, p_week_start date,
  p_day_starts timestamptz[], p_suggestion_kinds text[], p_value_types text[]
)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  jobs jsonb;
  ats_summary jsonb;
  trend jsonb;
  versions jsonb;
  weekly_edits bigint[];
begin
  if p_owner_id is null or p_owner_id is distinct from auth.uid() then
    raise insufficient_privilege using message = '仅可读取本人工作台';
  end if;

  begin
    jobs := public.get_workspace_job_summary(p_owner_id, p_today, p_stale_before, p_week_start);
  exception when data_exception then
    jobs := null;
  end;

  begin
    select to_jsonb(s) into ats_summary
    from public.get_dashboard_ats_summary(p_owner_id, p_suggestion_kinds, p_value_types) s;
  exception when data_exception then
    ats_summary := null;
  end;

  begin
    select coalesce(jsonb_agg(jsonb_build_object(
      'created_at', t.created_at, 'overall_score', t.overall_score
    ) order by t.ordinality), '[]'::jsonb) into trend
    from public.get_dashboard_ats_trend(p_owner_id) with ordinality t;
  exception when data_exception then
    trend := null;
  end;

  select coalesce(jsonb_agg(jsonb_build_object(
    'resume_id', v.resume_id, 'version_no', v.version_no,
    'created_at', v.created_at, 'source_type', v.source_type,
    'resume', jsonb_build_object('display_name', v.display_name)
  ) order by v.created_at desc, v.id desc), '[]'::jsonb) into versions
  from (
    select h.id, h.resume_id, h.version_no, h.created_at, h.source_type, r.display_name
    from public.resume_config_versions h
    join public.resume_config r on r.resume_id = h.resume_id and r.user_id = h.user_id
    where h.user_id = p_owner_id
    order by h.created_at desc, h.id desc
    limit 5
  ) v;

  begin
    weekly_edits := public.get_dashboard_version_edits(p_owner_id, p_day_starts);
  exception when data_exception then
    weekly_edits := null;
  end;

  return jsonb_build_object(
    'jobs', jobs, 'ats', ats_summary, 'trend', trend,
    'versions', versions, 'weeklyEdits', weekly_edits
  );
end;
$$;

revoke all on function public.get_workspace_insights(
  uuid, date, timestamptz, date, timestamptz[], text[], text[]
) from public, anon, authenticated, service_role;
grant execute on function public.get_workspace_insights(
  uuid, date, timestamptz, date, timestamptz[], text[], text[]
) to authenticated;
