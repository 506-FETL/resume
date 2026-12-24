begin;

-- 报告生成后，普通用户只可记录清单进度和已采用的建议。
revoke update on public.ats from public, anon, authenticated;

create function public.set_ats_checklist_progress(
  p_report bigint, p_resume uuid, p_item text, p_done boolean
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  checklist jsonb[];
  item_index integer;
begin
  select "fixChecklist" into checklist from public.ats
    where id = p_report and resume_id = p_resume and user_id = auth.uid()
      and private.current_user_owns_resume(resume_id) for update;
  if not found or p_done is null then raise exception 'ats_progress_conflict' using errcode = 'PS409'; end if;

  select min(i) into item_index from generate_subscripts(checklist, 1) i
    where checklist[i]->>'id' = p_item having count(*) = 1;
  if item_index is null then raise exception 'ats_progress_conflict' using errcode = 'PS409'; end if;

  if checklist[item_index]->'isDone' is distinct from to_jsonb(p_done) then
    update public.ats set "fixChecklist"[item_index] = jsonb_set(checklist[item_index], '{isDone}', to_jsonb(p_done))
      where id = p_report returning "fixChecklist" into checklist;
  end if;
  return checklist[item_index];
end;
$$;

-- 只比较和修改用户确认的建议。旧报告没有可用建议时，客户端的兼容建议追加到原数组。
create function public.apply_ats_suggestions(
  p_report bigint, p_resume uuid, p_changes jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  original jsonb;
  result jsonb;
  change jsonb;
  path text[];
  field jsonb;
  expected jsonb;
  applied jsonb;
begin
  select findings into original from public.ats
    where id = p_report and resume_id = p_resume and user_id = auth.uid()
      and private.current_user_owns_resume(resume_id) for update;
  if original is null or jsonb_typeof(p_changes) is distinct from 'array' or p_changes = '[]' then
    raise exception 'ats_progress_conflict' using errcode = 'PS409';
  end if;

  result := original;
  for change in select value from jsonb_array_elements(p_changes) loop
    path := array[change->>'severity', change->>'finding'];
    if not coalesce(path[1] in ('high','medium','low') and path[2] ~ '^[0-9]+$'
       and btrim((result #> path)->>'id') = change->>'id'
       and jsonb_typeof(result #> (path || array['fix'])) = 'object'
       and change ?& array['expected','after','index'],false) then
      raise exception 'ats_progress_conflict' using errcode = 'PS409';
    end if;

    path := path || array['fix','suggestions'];
    expected := change->'expected';
    if change->'index' = 'null'::jsonb then
      if jsonb_typeof(change->'fallback') is distinct from 'object' then
        raise exception 'ats_progress_conflict' using errcode = 'PS409';
      end if;
      applied := (case when jsonb_typeof(expected) = 'array' then expected else '[]'::jsonb end)
        || jsonb_build_array((change->'fallback') || jsonb_build_object('after',change->'after','fixed',true,'requiresUserInput',false));
    else
      if jsonb_typeof(expected) is distinct from 'object' or expected->'fixed' = 'true'::jsonb
        or (change->>'index') !~ '^[0-9]+$' then
        raise exception 'ats_progress_conflict' using errcode = 'PS409';
      end if;
      path := array_append(path, change->>'index');
      applied := expected || jsonb_build_object('after',change->'after','fixed',true,'requiresUserInput',false);
    end if;

    field := coalesce(result #> path,'null'::jsonb);
    if field = applied then continue; end if;
    if field is distinct from expected then
      raise exception 'ats_progress_conflict' using errcode = 'PS409';
    end if;
    result := jsonb_set(result, path, applied);
  end loop;

  if result is distinct from original then
    update public.ats set findings = result where id = p_report returning findings into result;
  end if;
  return result;
end;
$$;

revoke all on function public.set_ats_checklist_progress(bigint,uuid,text,boolean),
  public.apply_ats_suggestions(bigint,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.set_ats_checklist_progress(bigint,uuid,text,boolean),
  public.apply_ats_suggestions(bigint,uuid,jsonb) to authenticated;

commit;
