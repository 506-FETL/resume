begin;

-- 待办只保留定位、修订摘要和兼容建议的类别。展示时的正文及建议均来自原表。
create table private.ats_progress_receipts (
  ticket uuid primary key default gen_random_uuid(),
  report_id bigint not null references public.ats(id) on delete cascade,
  severity text not null check (severity in ('high','medium','low')),
  finding integer not null check (finding >= 0),
  ordinal integer not null check (ordinal >= -1),
  expected_hash bytea not null,
  saved_hash bytea not null,
  fallback_kind text,
  fallback_type text,
  unique (report_id,severity,finding,ordinal)
);
alter table private.ats_progress_receipts enable row level security;
revoke all on private.ats_progress_receipts from public, anon, authenticated;

-- 位置只来自报告。校验条目身份和字段值，不能从提交参数指定任意读取路径。
create function private.ats_saved_change(
  task private.ats_progress_receipts, findings jsonb, config jsonb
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
revoke all on function private.ats_saved_change(private.ats_progress_receipts,jsonb,jsonb)
  from public, anon, authenticated;

-- 生成核对依据，正文已经相同时也使用该依据，但无需登记待办。
create function private.ats_progress_intent(p_report bigint, change jsonb)
returns private.ats_progress_receipts language sql immutable set search_path = '' as $$
  select null::uuid, p_report, change->>'severity',(change->>'finding')::integer,
      coalesce((change->>'index')::integer,-1),
      sha256(convert_to((change->'expected')::text,'UTF8')),
      sha256(convert_to((change->'after')::text,'UTF8')),
      change #>> '{fallback,kind}',change #>> '{fallback,valueType}';
$$;
revoke all on function private.ats_progress_intent(bigint,jsonb) from public, anon, authenticated;

create function private.register_ats_progress(
  p_report bigint, p_resume uuid, p_changes jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  config jsonb;
  findings jsonb;
  change jsonb;
  task private.ats_progress_receipts;
  saved jsonb;
begin
  select to_jsonb(c) into config from public.resume_config c
    where c.user_id = auth.uid() and c.resume_id = p_resume for update;
  select a.findings into findings from public.ats a
    where a.id = p_report and a.user_id = auth.uid() and a.resume_id = p_resume for update;
  if config is null or findings is null or jsonb_typeof(p_changes) is distinct from 'array'
    or p_changes = '[]'::jsonb then raise exception 'ats_progress_conflict' using errcode = 'PS409'; end if;

  for change in select value from jsonb_array_elements(p_changes) loop
    if not (change ?& array['severity','finding','index','expected','after','id']) or
       (change->'index' <> 'null' and (change->>'index') !~ '^[0-9]+$') then
      raise exception 'ats_progress_conflict' using errcode = 'PS409';
    end if;
    task := private.ats_progress_intent(p_report,change);
    saved := private.ats_saved_change(task,findings,config);
    if saved is null or saved->>'id' is distinct from change->>'id'
       or (task.ordinal = -1 and (task.fallback_kind is null or task.fallback_type is null)) then
      raise exception 'ats_progress_conflict' using errcode = 'PS409';
    end if;

    insert into private.ats_progress_receipts as r
      (report_id,severity,finding,ordinal,expected_hash,saved_hash,fallback_kind,fallback_type)
    values (task.report_id,task.severity,task.finding,task.ordinal,task.expected_hash,
      task.saved_hash,task.fallback_kind,task.fallback_type)
    on conflict (report_id,severity,finding,ordinal) do update
      set ticket = case when (r.saved_hash,r.expected_hash,r.fallback_kind,r.fallback_type)
        is distinct from (excluded.saved_hash,excluded.expected_hash,excluded.fallback_kind,excluded.fallback_type)
        then excluded.ticket else r.ticket end,
        saved_hash = excluded.saved_hash, expected_hash = excluded.expected_hash,
        fallback_kind = excluded.fallback_kind, fallback_type = excluded.fallback_type;
  end loop;
end;
$$;

-- 文档仍通过原 invoker 函数和 RLS 保存。任何登记错误都回滚本次正文写入。
create function public.save_resume_with_ats_progress(
  p_resume_id uuid, p_user_id uuid, p_document jsonb, p_config jsonb, p_expected_heads text[],
  p_expected_updated_at timestamptz, p_report bigint, p_changes jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  receipt jsonb;
begin
  receipt := public.save_resume_document(p_resume_id,p_user_id,p_document,p_config,p_expected_heads,p_expected_updated_at);
  perform private.register_ats_progress(p_report,p_resume_id,p_changes);
  return receipt;
end;
$$;

-- 原报告更新保留逐条比对和已完成重放语义。只有通过同一事务内的正文校验才可提交。
alter function public.apply_ats_suggestions(bigint,uuid,jsonb) set schema private;
revoke all on function private.apply_ats_suggestions(bigint,uuid,jsonb) from public, anon, authenticated;

create function public.apply_ats_suggestions(p_report bigint,p_resume uuid,p_changes jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  config jsonb;
  original jsonb;
  result jsonb;
  change jsonb;
  task private.ats_progress_receipts;
  path text[];
begin
  select to_jsonb(c) into config from public.resume_config c
    where c.user_id = auth.uid() and c.resume_id = p_resume for update;
  select a.findings into original from public.ats a
    where a.id = p_report and a.user_id = auth.uid() and a.resume_id = p_resume for update;
  if config is null or original is null then
    raise exception 'ats_progress_conflict' using errcode = 'PS409';
  end if;

  result := private.apply_ats_suggestions(p_report,p_resume,p_changes);
  if result = original then return result; end if;

  for change in select value from jsonb_array_elements(p_changes) loop
    task := private.ats_progress_intent(p_report,change);
    path := array[task.severity,task.finding::text,'fix','suggestions'];
    if task.ordinal <> -1 then path := array_append(path,task.ordinal::text); end if;
    if (result #> path) is not distinct from (original #> path) then continue; end if;

    -- 已手动改成建议值的字段没有待办，也必须按原位置核对当前云端正文。
    if private.ats_saved_change(task,original,config) is null then
      raise exception 'ats_progress_conflict' using errcode = 'PS409';
    end if;
    delete from private.ats_progress_receipts t
      where t.report_id = p_report and t.severity = task.severity
        and t.finding = task.finding and t.ordinal = task.ordinal;
  end loop;
  return result;
end;
$$;
revoke all on function public.apply_ats_suggestions(bigint,uuid,jsonb) from public, anon;
grant execute on function public.apply_ats_suggestions(bigint,uuid,jsonb) to authenticated;

create function public.pending_ats_progress(p_report bigint, p_resume uuid)
returns table (ticket uuid, title text, available boolean)
language sql stable security definer set search_path = '' as $$
  select t.ticket, coalesce(a.findings -> t.severity -> t.finding ->> 'title','优化建议'),
    private.ats_saved_change(t,a.findings,to_jsonb(c)) is not null
  from private.ats_progress_receipts t
    join public.ats a on a.id = t.report_id
    join public.resume_config c on c.resume_id = a.resume_id and c.user_id = a.user_id
  where a.id = p_report and a.resume_id = p_resume and a.user_id = auth.uid()
  order by t.severity,t.finding,t.ordinal;
$$;

-- 只补记本次明确选中的待办。锁顺序与保存一致，原报告和正文任意一项变化时整组停止。
create function public.recover_ats_progress(p_report bigint,p_resume uuid,p_tickets uuid[])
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

  select jsonb_agg(private.ats_saved_change(t,findings,config)) into changes
    from private.ats_progress_receipts t where t.report_id = p_report and t.ticket = any(p_tickets);

  if config is null or findings is null or changes is null
     or jsonb_array_length(changes) <> cardinality(p_tickets)
     or changes @> '[null]'::jsonb then
    raise exception 'ats_progress_conflict' using errcode = 'PS409';
  end if;

  return public.apply_ats_suggestions(p_report,p_resume,changes);
end;
$$;

revoke all on function private.register_ats_progress(bigint,uuid,jsonb),
  public.save_resume_with_ats_progress(uuid,uuid,jsonb,jsonb,text[],timestamptz,bigint,jsonb),
  public.pending_ats_progress(bigint,uuid), public.recover_ats_progress(bigint,uuid,uuid[])
  from public, anon, authenticated;
grant execute on function private.register_ats_progress(bigint,uuid,jsonb),
  public.save_resume_with_ats_progress(uuid,uuid,jsonb,jsonb,text[],timestamptz,bigint,jsonb),
  public.pending_ats_progress(bigint,uuid), public.recover_ats_progress(bigint,uuid,uuid[])
  to authenticated;
commit;
