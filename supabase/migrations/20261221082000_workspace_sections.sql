-- 必传选择项以区分已有七参数签名。每个分支只计算选中的统计。
create function public.get_workspace_insights(
  p_owner_id uuid, p_today date, p_stale_before timestamptz, p_week_start date,
  p_day_starts timestamptz[], p_suggestion_kinds text[], p_value_types text[],
  p_sections text[]
)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  result jsonb := '{}';
  jobs jsonb;
  ats_summary jsonb;
  trend jsonb;
  versions jsonb;
  weekly_edits bigint[];
begin
  if p_owner_id is null or p_owner_id is distinct from auth.uid() then
    raise insufficient_privilege using message = '仅可读取本人工作台';
  end if;

  if p_sections is null or cardinality(p_sections) not between 1 and 5
     or not (p_sections <@ array['jobs','ats','trend','versions','weeklyEdits']::text[]) then
    raise invalid_parameter_value using message = '工作台统计项无效';
  end if;

  if 'jobs' = any(p_sections) then
    begin
      jobs := public.get_workspace_job_summary(p_owner_id, p_today, p_stale_before, p_week_start);
    exception when data_exception then
      jobs := null;
    end;
    result := result || jsonb_build_object('jobs', jobs);
  end if;

  if 'ats' = any(p_sections) then
    begin
      select to_jsonb(s) into ats_summary
      from public.get_dashboard_ats_summary(p_owner_id, p_suggestion_kinds, p_value_types) s;
    exception when data_exception then
      ats_summary := null;
    end;
    result := result || jsonb_build_object('ats', ats_summary);
  end if;

  if 'trend' = any(p_sections) then
    begin
      select coalesce(jsonb_agg(jsonb_build_object(
        'created_at', t.created_at, 'overall_score', t.overall_score
      ) order by t.ordinality), '[]'::jsonb) into trend
      from public.get_dashboard_ats_trend(p_owner_id) with ordinality t;
    exception when data_exception then
      trend := null;
    end;
    result := result || jsonb_build_object('trend', trend);
  end if;

  if 'versions' = any(p_sections) then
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
    result := result || jsonb_build_object('versions', versions);
  end if;

  if 'weeklyEdits' = any(p_sections) then
    begin
      weekly_edits := public.get_dashboard_version_edits(p_owner_id, p_day_starts);
    exception when data_exception then
      weekly_edits := null;
    end;
    result := result || jsonb_build_object('weeklyEdits', weekly_edits);
  end if;

  return result;
end;
$$;

revoke all on function public.get_workspace_insights(
  uuid, date, timestamptz, date, timestamptz[], text[], text[], text[]
) from public, anon, authenticated, service_role;
grant execute on function public.get_workspace_insights(
  uuid, date, timestamptz, date, timestamptz[], text[], text[], text[]
) to authenticated;
