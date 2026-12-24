begin;

-- 冻结只允许修改元数据。不能先将历史标成活动版本，再绕过原有正文保护。
CREATE OR REPLACE FUNCTION public.guard_resume_version_state()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF OLD.status = 'frozen' AND (
    NEW.status IS DISTINCT FROM OLD.status
    OR NEW.snapshot IS DISTINCT FROM OLD.snapshot
    OR NEW.content_hash IS DISTINCT FROM OLD.content_hash
    OR NEW.document_revision IS DISTINCT FROM OLD.document_revision
    OR NEW.projection_reference_date IS DISTINCT FROM OLD.projection_reference_date
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'frozen resume version is immutable';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.resume_id IS DISTINCT FROM OLD.resume_id
    OR NEW.user_id IS DISTINCT FROM OLD.user_id
    OR NEW.version_no IS DISTINCT FROM OLD.version_no THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'resume version identity is immutable';
  END IF;
  RETURN NEW;
END;
$$;

-- 备份、协作文档、当前简历、恢复版本和回执共用一次提交。
-- 回执只记录标识与修订。删除某个版本后仍能识别已完成操作。
create table private.resume_restore_receipts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  operation_id uuid not null,
  resume_id uuid not null references public.resume_config(resume_id) on delete cascade,
  target_id bigint not null,
  target_no integer not null,
  target_revision timestamptz not null,
  expected_revision timestamptz,
  applied_revision timestamptz not null,
  backup_id bigint,
  restored_id bigint not null,
  acknowledged boolean not null default false,
  primary key (owner_id, operation_id)
);
alter table private.resume_restore_receipts enable row level security;
revoke all on private.resume_restore_receipts from public, anon, authenticated;
create index resume_restore_pending on private.resume_restore_receipts(owner_id, resume_id) where not acknowledged;

-- 核对冻结正文与协作文档的表单投影。旧格式只允许名称迁移、空字段补齐、
-- 补条目标识和默认模板。照片不经过第二份客户端投影。
create function private.verified_restore_snapshot(src jsonb, projected jsonb)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  aliases constant jsonb := '{
    "jobIntent":"job_intent","applicationInfo":"application_info","eduBackground":"edu_background",
    "workExperience":"work_experience","internshipExperience":"internship_experience",
    "campusExperience":"campus_experience","projectExperience":"project_experience",
    "skillSpecialty":"skill_specialty","honorsCertificates":"honors_certificates","selfEvaluation":"self_evaluation"
  }';
  -- 与表单旧数据升级的空值一致，已有字段（包括未知扩展字段）不得改写。
  defaults constant jsonb := '{
    "basics":{"name":"Granular Resume","gender":"不填","birthMonth":"","phone":"","email":"",
      "workYears":"不填","maritalStatus":"不填","heightCm":0,"weightKg":0,"nation":"",
      "nativePlace":"","politicalStatus":"不填","customFields":[]},
    "job_intent":{"jobIntent":"","intentionalCity":"","expectedSalary":0,"dateEntry":"不填"},
    "application_info":{"applicationSchool":"","applicationMajor":""},
    "edu_background":{"items":[{"entryId":"default_edu_background_1","schoolName":"","professional":"","degree":"不填","duration":["",""],"eduInfo":""}]},
    "work_experience":{"items":[{"entryId":"default_work_experience_1","hidden":false,"companyName":"","position":"","workDuration":["",""],"workInfo":""}]},
    "internship_experience":{"items":[{"entryId":"default_internship_experience_1","hidden":false,"companyName":"","position":"","internshipDuration":["",""],"internshipInfo":""}]},
    "campus_experience":{"items":[{"entryId":"default_campus_experience_1","hidden":false,"experienceName":"","role":"","duration":["",""],"campusInfo":""}]},
    "project_experience":{"items":[{"entryId":"default_project_experience_1","hidden":false,"projectName":"","participantRole":"","projectDuration":["",""],"projectInfo":""}]},
    "skill_specialty":{"description":"","skills":[]},"honors_certificates":{"description":"","certificates":[]},
    "self_evaluation":{"content":""},"hobbies":{"description":"","hobbies":[]}
  }';
  section text;
  legacy text;
  body jsonb;
  field text;
  collection text;
  i integer;
  entry jsonb;
  original_id text;
  next_id text;
  seen text[];
  binding jsonb;
  section_order jsonb;
  visibility jsonb;
  spacing jsonb;
  font jsonb;
  family text;
  theme text;
begin
  if jsonb_typeof(src) is distinct from 'object' or projected #> '{basics,photo}' is not null then
    raise exception 'invalid_restore_snapshot' using errcode = '22023';
  end if;

  for section in select jsonb_object_keys(defaults) loop
    select key into legacy from jsonb_each_text(aliases) where value = section;
    body := coalesce(nullif(src -> section, 'null'), nullif(src -> legacy, 'null'), '{}'::jsonb);
    if jsonb_typeof(body) <> 'object' or jsonb_typeof(projected -> section) is distinct from 'object' then
      raise exception 'invalid_restore_section' using errcode = '22023';
    end if;
    if section = 'basics' then body := body - 'photo'; end if;
    if body = projected -> section then continue; end if;

    for field in select jsonb_object_keys(defaults -> section) loop
      if body ->> field is null then
        body := jsonb_set(body, array[field], defaults -> section -> field);
      end if;
    end loop;

    -- 只对缺失、无效、重复的标识接受兼容 ID。对照顺序和整条内容，禁止替换条目。
    collection := case section
      when 'skill_specialty' then 'skills' when 'honors_certificates' then 'certificates'
      when 'hobbies' then 'hobbies' else 'items' end;
    if defaults -> section ? collection and body -> collection is distinct from projected -> section -> collection then
      seen := '{}';
      for i in 0..jsonb_array_length(body -> collection)-1 loop
        entry := body -> collection -> i;
        if jsonb_typeof(entry) <> 'object' then continue; end if;
        original_id := case when jsonb_typeof(entry -> 'entryId') = 'string'
          then regexp_replace(entry ->> 'entryId', '^[[:space:]]+|[[:space:]]+$', '', 'g') end;
        next_id := projected -> section -> collection -> i ->> 'entryId';
        if next_id is null or next_id = any(seen) or
          (case when length(original_id) between 1 and 128 and original_id <> all(seen)
            then next_id <> original_id else next_id !~ '^legacy_[0-9a-f]{16}(_[1-9][0-9]*)?$' end) then
          raise exception 'restore_entry_changed' using errcode = 'PS409';
        end if;
        seen := array_append(seen, next_id);
        body := jsonb_set(body, array[collection,i::text,'entryId'], to_jsonb(next_id));
      end loop;
    end if;
    if body is distinct from projected -> section then
      raise exception 'restore_content_changed' using errcode = 'PS409';
    end if;
  end loop;

  binding := coalesce(nullif(src -> 'templateBinding','null'),src -> 'template_binding');
  if jsonb_typeof(binding) is distinct from 'object' then binding := null; end if;
  if not coalesce(binding ->> 'source' = 'official'
     and jsonb_typeof(binding -> 'templateId') = 'string'
     and binding ->> 'templateId' ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(binding ->> 'templateId') <= 80
     and jsonb_typeof(binding -> 'templateVersion') = 'number'
     and binding -> 'templateVersion' between '1'::jsonb and '9007199254740991'::jsonb
     and binding ->> 'templateVersion' ~ '^[1-9][0-9]*(\.0+)?$'
     and binding - array['source','templateId','templateVersion'] = '{}', false) then
    select jsonb_build_object('source','official','templateId',template_id,'templateVersion',current_version)
    into binding from public.official_resume_template_catalog where template_id = 'default' and listed;
  end if;

  if jsonb_typeof(src -> 'order') = 'array' then
    select coalesce(jsonb_agg(coalesce(aliases -> value, to_jsonb(value)) order by ord),'[]') into section_order
    from jsonb_array_elements_text(src -> 'order') with ordinality as ordered(value,ord);
  else
    section_order := '["basics","job_intent","application_info","edu_background","work_experience",
      "internship_experience","campus_experience","project_experience","skill_specialty",
      "honors_certificates","self_evaluation","hobbies"]';
  end if;
  select jsonb_object_agg(key, key = 'application_info') into visibility
  from jsonb_each(defaults) where key <> 'basics';
  if jsonb_typeof(src -> 'visibility') = 'object' then
    for field in select jsonb_object_keys(src -> 'visibility') loop
      section := coalesce(aliases ->> field,field);
      if visibility ? section and jsonb_typeof(src -> 'visibility' -> field) = 'boolean' then
        visibility := jsonb_set(visibility,array[section],src -> 'visibility' -> field);
      end if;
    end loop;
  end if;
  if binding is null or binding is distinct from projected -> 'templateBinding'
     or section_order is distinct from projected -> 'order'
     or visibility is distinct from projected -> 'visibility'
     or projected ->> 'type' is distinct from
       (case when src ->> 'type' in ('modern','simple') then src ->> 'type' else 'default' end) then
    raise exception 'restore_layout_changed' using errcode = 'PS409';
  end if;

  spacing := jsonb_build_object(
    'sectionSpacing',coalesce(src #> '{spacing,sectionSpacing}','20'),
    'lineHeight',coalesce(src #> '{spacing,lineHeight}','1.6'),
    'pageMargin',coalesce(src #> '{spacing,pageMargin}','16'));
  if not (spacing -> 'sectionSpacing' between '0'::jsonb and '100'::jsonb
      and spacing -> 'lineHeight' between '1'::jsonb and '3'::jsonb
      and spacing -> 'pageMargin' between '0'::jsonb and '100'::jsonb) then
    spacing := '{"sectionSpacing":20,"lineHeight":1.6,"pageMargin":16}';
  end if;
  family := src #>> '{font,fontFamily}';
  font := jsonb_build_object('fontSize',coalesce(src #> '{font,fontSize}','14'),
    'fontFamily',case
      when family in ('ibm-plex-sans-sc','noto-serif-sc','lxgw-wenkai','arimo','tinos','zcool-xiaowei') then family
      when family in ('SimSun','Times New Roman','Georgia') then 'noto-serif-sc'
      when family = 'KaiTi' then 'lxgw-wenkai' else 'noto-sans-sc' end);
  if font -> 'fontSize' not between '10'::jsonb and '24'::jsonb then
    font := '{"fontSize":14,"fontFamily":"noto-sans-sc"}';
  end if;
  theme := src #>> '{theme,theme}';
  if spacing is distinct from projected -> 'spacing' or font is distinct from projected -> 'font'
     or jsonb_build_object('theme',case when theme in ('blue','green','purple','orange','gray')
        then theme else 'default' end) is distinct from projected -> 'theme' then
    raise exception 'restore_appearance_changed' using errcode = 'PS409';
  end if;

  return jsonb_set(projected, '{basics,photo}',coalesce(src #> '{basics,photo}','null'::jsonb));
end;
$$;
revoke all on function private.verified_restore_snapshot(jsonb,jsonb) from public, anon, authenticated;

create function public.restore_resume_version(
  p_owner uuid, p_resume_id uuid, p_operation uuid, p_target_id bigint,
  p_target_no integer, p_target_revision timestamptz,
  p_expected_revision timestamptz, p_with_backup boolean,
  p_document jsonb, p_expected_heads text[], p_snapshot jsonb,
  p_content_hash text, p_backup_hash text
) returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '3s' as $$
declare
  current_row public.resume_config%rowtype;
  target public.resume_config_versions%rowtype;
  backup public.resume_config_versions%rowtype;
  restored public.resume_config_versions%rowtype;
  previous private.resume_restore_receipts%rowtype;
  config jsonb;
  restored_snapshot jsonb;
  before_snapshot jsonb;
  saved jsonb;
  reference_day date := (statement_timestamp() at time zone 'UTC')::date;
begin
  if auth.uid() is null or p_owner is distinct from auth.uid() then
    raise exception 'restore_owner_changed' using errcode = '42501';
  end if;
  if p_operation is null or p_target_id is null or p_with_backup is null
     or p_target_revision is null or not isfinite(p_target_revision) or p_target_no is null
     or jsonb_typeof(p_snapshot) is distinct from 'object'
     or not (p_snapshot ?& array[
       'basics','job_intent','application_info','edu_background','work_experience',
       'internship_experience','campus_experience','project_experience','skill_specialty',
       'honors_certificates','self_evaluation','hobbies','order','visibility','type',
       'templateBinding','spacing','font','theme'
     ]) or (select count(*) from jsonb_object_keys(p_snapshot)) <> 19
     or p_content_hash is null or p_content_hash !~ '^[0-9a-f]{64}$'
     or p_with_backup <> (p_backup_hash is not null)
     or (p_backup_hash is not null and p_backup_hash !~ '^[0-9a-f]{64}$')
     or (p_expected_revision is not null and not isfinite(p_expected_revision)) then
    raise exception 'invalid_restore' using errcode = '22023';
  end if;

  -- 与保存正文、创建历史版本、冻结分享的取锁顺序一致。
  select * into current_row from public.resume_config
    where user_id = p_owner and resume_id = p_resume_id
      and (parent_resume_id is null or private.current_user_owns_resume(parent_resume_id))
    for update;
  if not found then raise exception 'restore_unavailable' using errcode = '42501'; end if;

  select * into previous from private.resume_restore_receipts
    where owner_id = p_owner and operation_id = p_operation;

  if found then
    if previous.resume_id <> p_resume_id or previous.target_id <> p_target_id
       or previous.target_no <> p_target_no or previous.target_revision <> p_target_revision
       or previous.expected_revision is distinct from p_expected_revision
       or (previous.backup_id is not null) <> p_with_backup then
      raise exception 'restore_intent_changed' using errcode = 'PS409';
    end if;

    -- 重放只确认原事务，不把过去的正文作为最新版本返回。
    return jsonb_build_object('operation_id', p_operation, 'resume_id', p_resume_id,
      'target_id', p_target_id, 'target_no', p_target_no, 'replayed', true);
  end if;

  if current_row.updated_at is distinct from p_expected_revision or current_row.derived_status = 'generating' then
    raise exception 'restore_revision_changed' using errcode = 'PS409';
  end if;

  select * into target from public.resume_config_versions
    where user_id = p_owner and resume_id = p_resume_id and id = p_target_id and status = 'frozen'
      and version_no = p_target_no and updated_at = p_target_revision
    for share;
  if not found then raise exception 'restore_target_unavailable' using errcode = 'PS409'; end if;

  -- 即使正文相同，也要核对本次生成文档时见到的协作版本。
  if (select heads from public.automerge_documents
      where user_id = p_owner and resume_id = p_resume_id for update)
     is distinct from p_expected_heads then
    raise exception 'restore_document_changed' using errcode = 'PS409';
  end if;

  restored_snapshot := private.verified_restore_snapshot(target.snapshot, p_snapshot);
  config := (restored_snapshot - 'templateBinding') ||
    jsonb_build_object('template_binding',restored_snapshot -> 'templateBinding');
  if p_with_backup then
    -- 备份来自锁内原记录，不能把浏览器提交的另一份正文当成备份。
    select jsonb_object_agg(key, value) into before_snapshot
      from jsonb_each(to_jsonb(current_row)) where config ? key;
    before_snapshot := (before_snapshot - 'template_binding') ||
      jsonb_build_object('templateBinding', current_row.template_binding);

    insert into public.resume_config_versions(
      user_id, resume_id, version_name, description, source_type, tags,
      snapshot, content_hash, base_updated_at, status, projection_reference_date
    ) values (
      p_owner, p_resume_id, '恢复前备份', format('恢复到 V%s 前自动保存',target.version_no),
      'autosave', '["恢复前备份"]'::jsonb, before_snapshot, p_backup_hash,
      p_expected_revision, 'frozen', reference_day
    ) returning * into backup;
  end if;

  saved := public.save_resume_document(p_resume_id,p_owner,p_document,config,p_expected_heads,p_expected_revision);

  insert into public.resume_config_versions(
    user_id, resume_id, version_name, description, milestone_name, source_type, tags,
    snapshot, content_hash, base_updated_at, status, projection_reference_date
  ) values (
    p_owner, p_resume_id, format('从 V%s 恢复',target.version_no),
    case when nullif(btrim(target.version_name),'') is not null
      then format('从「%s」恢复当前内容',target.version_name)
      else format('从 V%s 恢复当前内容',target.version_no) end,
    nullif(btrim(target.milestone_name),''), 'restore', coalesce(target.tags,'[]'::jsonb),
    restored_snapshot, p_content_hash, p_expected_revision, 'frozen', reference_day
  ) returning * into restored;

  insert into private.resume_restore_receipts(
    owner_id, operation_id, resume_id, target_id, target_no, target_revision, expected_revision,
    applied_revision, backup_id, restored_id
  ) values (
    p_owner,p_operation,p_resume_id,p_target_id,target.version_no,target.updated_at,p_expected_revision,
    (saved->>'updated_at')::timestamptz,backup.id,restored.id
  );

  return jsonb_build_object('operation_id',p_operation,'resume_id',p_resume_id,
    'target_id',p_target_id,'target_no',p_target_no,'replayed',false,'current',saved,
    'restored',to_jsonb(restored) - 'snapshot',
    'backup',case when p_with_backup then to_jsonb(backup) - 'snapshot' end);
end;
$$;

-- 未确认操作可在刷新后按账号核实。不从恢复回执推断当前正文仍是该版本。
create function public.pending_resume_restores(p_resume_id uuid)
returns table(operation_id uuid, target_no integer, restored_id bigint, still_current boolean, version_exists boolean)
language sql stable security definer set search_path = '' as $$
  select r.operation_id, r.target_no, r.restored_id,
    c.updated_at is not distinct from r.applied_revision,
    v.id is not null
  from private.resume_restore_receipts r
  join public.resume_config c on c.resume_id = r.resume_id and c.user_id = r.owner_id
  left join public.resume_config_versions v on v.id = r.restored_id
    and v.resume_id = r.resume_id and v.user_id = r.owner_id and v.status = 'frozen'
  where r.owner_id = auth.uid() and r.resume_id = p_resume_id and not r.acknowledged
  order by r.restored_id desc
$$;

create function public.acknowledge_resume_restores(p_resume_id uuid, p_operations uuid[])
returns void language sql security definer set search_path = '' as $$
  update private.resume_restore_receipts set acknowledged = true
  where owner_id = auth.uid() and resume_id = p_resume_id
    and operation_id = any(p_operations) and not acknowledged
$$;

revoke all on function
  public.restore_resume_version(uuid,uuid,uuid,bigint,integer,timestamptz,timestamptz,boolean,jsonb,text[],jsonb,text,text),
  public.pending_resume_restores(uuid), public.acknowledge_resume_restores(uuid,uuid[])
  from public, anon, authenticated;
grant execute on function
  public.restore_resume_version(uuid,uuid,uuid,bigint,integer,timestamptz,timestamptz,boolean,jsonb,text[],jsonb,text,text),
  public.pending_resume_restores(uuid), public.acknowledge_resume_restores(uuid,uuid[])
  to authenticated;

-- 保留现有鉴权和分页，仅补充打开恢复确认时需固定的版本修订。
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
    'total', (select count(*) from matches),
    'latest', (select jsonb_build_object('id', v.id, 'version_no', v.version_no, 'content_hash', v.content_hash)
      from public.resume_config_versions v where v.user_id = (select auth.uid())
        and v.resume_id = p_resume_id and v.status = 'frozen' order by v.version_no desc limit 1),
    'items', coalesce((select jsonb_agg(to_jsonb(p) order by
      case when p_oldest_first then p.version_no end asc, p.version_no desc)
      from page p), '[]'::jsonb)
  )
$$;

commit;
