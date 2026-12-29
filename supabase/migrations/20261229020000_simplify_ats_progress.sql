BEGIN;
-- release: maintenance

-- 升级前登记的待办仍可由原用户补记，客户端不能再登记新待办。
REVOKE EXECUTE ON FUNCTION private.register_ats_progress(bigint,uuid,jsonb) FROM PUBLIC,anon,authenticated;
DROP FUNCTION private.register_ats_progress(bigint,uuid,jsonb);
DROP FUNCTION private.ats_progress_intent(bigint,jsonb);

-- 旧版补记成功后可能仍留有回执。只清理原位置已完成、采纳值也吻合的待办。
-- 兼容建议追加在数组末尾，ordinal = -1 正好指向该项，另核对建议类型。
WITH prior AS (
  SELECT t.*, a.findings #> ARRAY[t.severity, t.finding::text, 'fix', 'suggestions', t.ordinal::text] AS suggestion
  FROM private.ats_progress_receipts t JOIN public.ats a ON a.id = t.report_id
)
DELETE FROM private.ats_progress_receipts r USING prior p
WHERE r.ticket = p.ticket AND p.suggestion->'fixed' = 'true'::jsonb
  AND sha256(convert_to((p.suggestion->'after')::text, 'UTF8')) = r.saved_hash
  AND (p.ordinal >= 0 OR (
    p.suggestion->>'kind' = p.fallback_kind AND p.suggestion->>'valueType' = p.fallback_type
  ));

CREATE TYPE private.ats_suggestion_check AS (
  report_id bigint, severity text, finding integer, ordinal integer, expected_hash bytea,
  saved_hash bytea, fallback_kind text, fallback_type text
);

create function private.ats_saved_change(
  task private.ats_suggestion_check, findings jsonb, config jsonb
) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  item jsonb := findings -> task.severity -> task.finding;
  suggestions jsonb := item #> '{fix,suggestions}';
  original jsonb;
  location jsonb;
  parts text[];
  entry jsonb;
  content jsonb;
  fallback jsonb;
  evidence jsonb;
begin
  if task.ordinal = -1 then
    original := coalesce(suggestions,'null'::jsonb);
    location := item -> 'locate';
    select value into evidence from jsonb_array_elements(
      case when jsonb_typeof(item #> '{why,evidence}') = 'array'
        then item #> '{why,evidence}' else '[]'::jsonb end)
      where value #>> '{locate,path}' = location ->> 'path' and value ? 'rawValue' limit 1;
    if not found then return null; end if;
    fallback := jsonb_build_object('kind',task.fallback_kind,'valueType',task.fallback_type,
      'locate',location,'before',evidence->'rawValue','reason',coalesce(item #>> '{fix,summary}',''));
  else
    original := suggestions -> task.ordinal;
    location := original -> 'locate';
    if original -> 'fixed' = 'true'::jsonb then return null; end if;
  end if;

  if item is null or original is null or location is null or
    sha256(convert_to(original::text,'UTF8')) is distinct from task.expected_hash then
    return null;
  end if;

  parts := string_to_array(translate(location ->> 'path','[]','.'),'.');
  if parts[1] is null or parts[1] not in ('basics','job_intent','application_info',
      'edu_background','work_experience','internship_experience','campus_experience',
      'project_experience','skill_specialty','honors_certificates','self_evaluation','hobbies')
     or cardinality(parts) < 2 or '' = any(parts) then return null; end if;

  if cardinality(parts) > 2 and parts[2] in ('items','skills','certificates','hobbies') then
    entry := config #> parts[1:3];
    if nullif(location->>'entryId','') is null or parts[3] !~ '^[0-9]+$'
       or entry->>'entryId' is distinct from location->>'entryId'
       or entry->'hidden' = 'true'::jsonb then return null; end if;
  end if;

  if parts[1] = 'basics' and parts[2] = 'customFields' and cardinality(parts) > 2 then
    entry := config #> parts[1:3];
    if nullif(btrim(location->>'fieldLabel'),'') is null or parts[3] !~ '^[0-9]+$'
       or entry->>'label' is distinct from location->>'fieldLabel'
       or (select count(*) from jsonb_array_elements(config #> '{basics,customFields}')
           where value->>'label' = location->>'fieldLabel') <> 1 then return null; end if;
  end if;

  content := config #> parts;
  if content is null or sha256(convert_to(content::text,'UTF8')) is distinct from task.saved_hash then
    return null;
  end if;
  return jsonb_build_object('severity',task.severity,'finding',task.finding,
      'index',nullif(task.ordinal,-1),'id',btrim(item->>'id'),
      'expected',original,'after',content,'fallback',fallback);
end;
$$;
revoke all on function private.ats_saved_change(private.ats_suggestion_check,jsonb,jsonb)
  from public, anon, authenticated;

-- 生成核对依据，正文已经相同时也使用该依据，但无需登记待办。
create function private.ats_progress_intent(p_report bigint, change jsonb)
returns private.ats_suggestion_check language sql immutable set search_path = '' as $$
  select p_report, change->>'severity',(change->>'finding')::integer,
      coalesce((change->>'index')::integer,-1),
      sha256(convert_to((change->'expected')::text,'UTF8')),
      sha256(convert_to((change->'after')::text,'UTF8')),
      change #>> '{fallback,kind}',change #>> '{fallback,valueType}';
$$;
revoke all on function private.ats_progress_intent(bigint,jsonb) from public, anon, authenticated;

create or replace function public.pending_ats_progress(p_report bigint, p_resume uuid)
returns table (ticket uuid, title text, available boolean)
language sql stable security definer set search_path = '' as $$
  select t.ticket, coalesce(a.findings -> t.severity -> t.finding ->> 'title','优化建议'),
    private.ats_saved_change(row(t.report_id,t.severity,t.finding,t.ordinal,
      t.expected_hash,t.saved_hash,t.fallback_kind,t.fallback_type)::private.ats_suggestion_check,a.findings,to_jsonb(c)) is not null
  from private.ats_progress_receipts t
    join public.ats a on a.id = t.report_id
    join public.resume_config c on c.resume_id = a.resume_id and c.user_id = a.user_id
  where a.id = p_report and a.resume_id = p_resume and a.user_id = auth.uid()
  order by t.severity,t.finding,t.ordinal;
$$;

-- 只补记本次明确选中的待办。锁顺序与保存一致，原报告和正文任意一项变化时整组停止。
create or replace function public.recover_ats_progress(p_report bigint,p_resume uuid,p_tickets uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  config jsonb;
  findings jsonb;
  changes jsonb;
begin
  select to_jsonb(c) into config from public.resume_config c
    where c.user_id = auth.uid() and c.resume_id = p_resume for update;
  select a.findings into findings from public.ats a
    where a.id = p_report and a.user_id = auth.uid() and a.resume_id = p_resume for update;

  select jsonb_agg(private.ats_saved_change(row(t.report_id,t.severity,t.finding,t.ordinal,
      t.expected_hash,t.saved_hash,t.fallback_kind,t.fallback_type)::private.ats_suggestion_check,findings,config)) into changes
    from private.ats_progress_receipts t where t.report_id = p_report and t.ticket = any(p_tickets);

  if config is null or findings is null or changes is null
     or jsonb_array_length(changes) <> cardinality(p_tickets)
     or changes @> '[null]'::jsonb then
    raise exception 'ats_progress_conflict' using errcode = 'PS409';
  end if;

  return public.apply_ats_suggestions(p_report,p_resume,changes);
end;
$$;


DROP FUNCTION private.ats_saved_change(private.ats_progress_receipts,jsonb,jsonb);

CREATE OR REPLACE FUNCTION public.save_resume_with_ats_progress(
  p_resume_id uuid, p_user_id uuid, p_document jsonb, p_config jsonb, p_expected_heads text[],
  p_expected_updated_at timestamptz, p_report bigint, p_changes jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE
  receipt jsonb;
  findings jsonb;
BEGIN
  receipt := public.save_resume_document(
    p_resume_id, p_user_id, p_document, p_config, p_expected_heads, p_expected_updated_at
  );

  PERFORM private.clear_resume_yjs_state(p_resume_id);

  findings := public.apply_ats_suggestions(p_report, p_resume_id, p_changes);

  RETURN receipt || jsonb_build_object(
    'ats', jsonb_build_object('status', 'saved', 'findings', findings)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_ats_suggestions(
  p_report bigint,
  p_resume uuid,
  p_changes jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  config jsonb;
  original jsonb;
  result jsonb;
  change jsonb;
  task private.ats_suggestion_check;
  path text[];
BEGIN
  SELECT to_jsonb(c) INTO config FROM public.resume_config c
    WHERE c.user_id = auth.uid() AND c.resume_id = p_resume FOR UPDATE;
  SELECT a.findings INTO original FROM public.ats a
    WHERE a.id = p_report AND a.user_id = auth.uid() AND a.resume_id = p_resume FOR UPDATE;
  IF config IS NULL OR original IS NULL THEN
    RAISE EXCEPTION 'ats_progress_conflict' USING ERRCODE = 'PS409';
  END IF;

  result := private.apply_ats_suggestions(p_report, p_resume, p_changes);
  IF result = original THEN RETURN result; END IF;

  FOR change IN SELECT value FROM jsonb_array_elements(p_changes) LOOP
    task := private.ats_progress_intent(p_report, change);
    path := ARRAY[task.severity, task.finding::text, 'fix', 'suggestions'];
    IF task.ordinal <> -1 THEN path := array_append(path, task.ordinal::text); END IF;
    IF (result #> path) IS NOT DISTINCT FROM (original #> path) THEN CONTINUE; END IF;

    IF private.ats_saved_change(task, original, config) IS NULL THEN
      RAISE EXCEPTION 'ats_progress_conflict' USING ERRCODE = 'PS409';
    END IF;

    -- 仅回收已经核对过同一建议及正文值的旧待办。旧客户端退出后可连同 pending/recover 移除。
    DELETE FROM private.ats_progress_receipts t
    WHERE t.report_id = p_report AND t.severity = task.severity
      AND t.finding = task.finding AND t.ordinal = task.ordinal
      AND t.expected_hash = task.expected_hash AND t.saved_hash = task.saved_hash;
  END LOOP;

  RETURN result;
END;
$$;

COMMIT;
