begin;
-- release: maintenance

-- 直接比较锁定的持久化正文。快捷保存来自配置列，手动快照使用 templateBinding。
-- 不在 SQL 补新字段、重排条目或推断默认值。2026 旧格式验证器冻结，仅供旧字段和缺省值兼容。
alter function private.verified_restore_snapshot(jsonb,jsonb) rename to verify_legacy_restore_2026;
create function private.verified_restore_snapshot(src jsonb, projected jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  required constant text[] := array[
    'basics','job_intent','application_info','edu_background','work_experience','internship_experience',
    'campus_experience','project_experience','skill_specialty','honors_certificates','self_evaluation',
    'hobbies','order','visibility','type','templateBinding','spacing','font','theme'
  ];
  locked jsonb;
begin
  if jsonb_typeof(src) is distinct from 'object' or jsonb_typeof(projected) is distinct from 'object'
     or not projected ?& required or projected #- '{basics,photo}' is distinct from projected
     or projected - required <> '{}'::jsonb then
    raise exception 'invalid_restore_snapshot' using errcode='22023';
  end if;
  if src ? 'template_binding' and not src ? 'templateBinding' then
    src := jsonb_set(src,'{templateBinding}',src->'template_binding');
  end if;
  select jsonb_object_agg(key,value) into locked from jsonb_each(src) where key = any(required);
  if locked #- '{basics,photo}' = projected then
    return jsonb_set(locked,'{basics,photo}',coalesce(locked#>'{basics,photo}','null'));
  end if;
  return private.verify_legacy_restore_2026(src,projected);
end;
$$;
revoke all on function private.verified_restore_snapshot(jsonb,jsonb) from public,anon,authenticated;

-- 首页返回未确认的恢复摘要，旧端依然可单独核对操作号。读取不改变已读状态。
create or replace function public.list_history_version_page(
  p_resume_id uuid, p_keyword text, p_source text, p_milestone_only boolean,
  p_oldest_first boolean, p_page integer
) returns jsonb language sql stable security invoker set search_path = ''
as $$
  with matches as not materialized (
    select v.id, v.version_no, v.version_name, v.description, v.milestone_name,
      v.source_type, v.tags, v.created_at, v.updated_at, v.company_id, v.submitted_at,
      v.projection_reference_date
    from public.resume_config_versions v
    where v.user_id = (select auth.uid()) and v.resume_id = p_resume_id
      and v.status = 'frozen'
      and (p_source = 'all' or v.source_type = p_source)
      and (not p_milestone_only or nullif(btrim(v.milestone_name), '') is not null)
      and (p_keyword = '' or strpos(lower(concat_ws(E'\n',
        coalesce(nullif(btrim(v.version_name), ''), '版本 V' || v.version_no),
        coalesce(v.description, ''), coalesce(v.milestone_name, ''),
        (select string_agg(btrim(tag), E'\n' order by pos)
         from jsonb_array_elements_text(v.tags) with ordinality as tag_items(tag,pos)
         where btrim(tag) <> '')
      )), lower(p_keyword)) > 0)
  ), page as (
    select m.* from matches m
    order by case when p_oldest_first then m.version_no end asc, m.version_no desc
    limit 10 offset (greatest(p_page, 0)::bigint * 10)
  )
  select jsonb_build_object(
    'pending', case when p_page = 0 then coalesce(
      (select jsonb_agg(to_jsonb(r) order by r.restored_id desc)
       from public.pending_resume_restores(p_resume_id) r), '[]'::jsonb)
      else '[]'::jsonb end,
    'total', (select count(*) from matches),
    'latest', (select jsonb_build_object('id', v.id, 'version_no', v.version_no, 'content_hash', v.content_hash)
      from public.resume_config_versions v where v.user_id = (select auth.uid())
        and v.resume_id = p_resume_id and v.status = 'frozen' order by v.version_no desc limit 1),
    'items', coalesce((select jsonb_agg(to_jsonb(p) order by
      case when p_oldest_first then p.version_no end asc, p.version_no desc)
      from page p), '[]'::jsonb)
  )
$$;

revoke all on function public.list_history_version_page(uuid,text,text,boolean,boolean,integer) from public,anon;
grant execute on function public.list_history_version_page(uuid,text,text,boolean,boolean,integer) to authenticated;

commit;
