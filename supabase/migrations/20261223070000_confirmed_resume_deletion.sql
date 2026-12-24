begin;

-- 只读取关联项的身份与修订。返回计数与比较值，避免把评论、分享令牌和历史正文传给客户端。
create function private.resume_deletion_impact(p_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with related as (
    select
      (select jsonb_agg(jsonb_build_array(id, updated_at) order by id)
        from public.resume_config_versions where resume_id = p_id and status = 'frozen') as versions,
      (select jsonb_agg(jsonb_build_array(id, settings_revision, version_id, current_release_id) order by id)
        from public.resume_shares where resume_id = p_id) as shares,
      (select jsonb_agg(jsonb_build_array(id, next_event_seq) order by id)
        from public.resume_comment_scopes where resume_id = p_id and next_event_seq > 0) as events,
      (select count(*) from public.resume_comment_scopes s
        join public.resume_comment_threads t on t.scope_id = s.id
        join public.resume_comments c on c.thread_id = t.id
        where s.resume_id = p_id and t.deleted_at is null and c.deleted_at is null) as comments,
      (select jsonb_agg(id order by id) from public.company where resume_id = p_id) as jobs,
      (select jsonb_agg(jsonb_build_array(resume_id, updated_at) order by resume_id) from public.resume_config where parent_resume_id = p_id) as children,
      (select jsonb_agg(jsonb_build_array(source_id, version_id) order by source_id)
        from public.experience_source_relations where resume_id = p_id) as sources,
      (select jsonb_agg(jsonb_build_array(id, xmin::text) order by id) from public.ats where resume_id = p_id) as reports,
      (select jsonb_build_array(id, heads, updated_at) from public.automerge_documents where resume_id = p_id) as document
  )
  select jsonb_build_object(
    'revision', md5(to_jsonb(r)::text),
    'versions', coalesce(jsonb_array_length(versions), 0),
    'shares', coalesce(jsonb_array_length(shares), 0),
    'comments', comments,
    'jobs', coalesce(jsonb_array_length(jobs), 0),
    'dependent', versions is not null or shares is not null or comments > 0 or jobs is not null
      or children is not null or sources is not null or reports is not null
  ) from related r;
$$;
revoke all on function private.resume_deletion_impact(uuid) from public, anon, authenticated;

create function public.prepare_resume_deletion(p_owner uuid, p_resume_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(r.resume_id, private.resume_deletion_impact(r.resume_id)), '{}')
  from public.resume_config r
  where p_owner = auth.uid() and r.user_id = p_owner and r.resume_id = any(p_resume_ids);
$$;
revoke all on function public.prepare_resume_deletion(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.prepare_resume_deletion(uuid, uuid[]) to authenticated;

-- 与用户确认的快照逐项比较。一次删除所有匹配项，避免先删父稿再删子稿时
-- 外键置空导致本次选择中的子稿修订变化。
create function public.delete_confirmed_resumes(p_owner uuid, p_targets jsonb)
returns jsonb language plpgsql security definer set search_path = '' set lock_timeout = '3s' as $$
declare
  receipts jsonb;
  ids uuid[];
  matched uuid[];
  removed uuid[];
begin
  if auth.uid() is null or p_owner is distinct from auth.uid() then
    raise exception 'account_changed' using errcode = '42501';
  end if;
  if jsonb_typeof(p_targets) is distinct from 'array'
     or jsonb_array_length(p_targets) = 0
     or exists (
       select 1 from jsonb_array_elements(p_targets) item
       where item->>'id' is null or item->>'revision' is null
         or (item ? 'draft' and (
            (item->'draft'->>'status') is null
            or item->'draft'->>'status' not in ('generating','failed','ready')
            or not ((item->'draft') ? 'parentResumeId')
            or (item->'draft'->>'status' = 'ready' and item->'draft'->>'parentResumeId' is null)
         ))
     )
     or exists (
       select 1 from jsonb_array_elements(p_targets) item
       group by (item->>'id')::uuid having count(*) > 1
     ) then
    raise exception 'invalid_deletion_target' using errcode = '22023';
  end if;

  -- 锁与复核分不同语句。等待已有写入结束后，下一条语句才能看见对方刚提交的关联项。
  select array_agg(locked.resume_id) into ids from (
    select r.resume_id from public.resume_config r
    where r.user_id = p_owner and r.resume_id in (
      select (item->>'id')::uuid from jsonb_array_elements(p_targets) item
    )
    order by r.resume_id for update
  ) locked;

  -- 绑定和投递可能已持有岗位锁，不在持有简历锁时反向排队。
  perform 1 from public.company where resume_id = any(ids) order by id for update nowait;
  perform 1 from public.resume_config where parent_resume_id = any(ids) order by resume_id for update nowait;
  perform 1 from public.resume_config_versions where resume_id = any(ids) order by id for update;
  perform 1 from public.resume_shares where resume_id = any(ids) order by id for update;
  perform 1 from public.resume_comment_scopes where resume_id = any(ids) order by id for update;
  perform 1 from public.experience_source_relations where resume_id = any(ids) order by source_id for update;
  perform 1 from public.ats where resume_id = any(ids) order by id for update;
  perform 1 from public.automerge_documents where resume_id = any(ids) order by id for update;

  with recursive targets as materialized (
    select (item->>'id')::uuid as id, (item->>'revision')::timestamptz as revision,
           item->'draft' as draft, item->'impact' as impact
    from jsonb_array_elements(p_targets) item
  ), owned as materialized (
    select r.resume_id, coalesce(r.updated_at, r.created_at) as revision,
           r.derived_status, r.parent_resume_id, private.resume_deletion_impact(r.resume_id) as impact
    from public.resume_config r join targets t on r.resume_id = t.id
    where r.user_id = p_owner and r.resume_id = any(ids)
  ), eligible as materialized (
    select o.resume_id
    from owned o join targets t on o.resume_id = t.id
    where o.revision = t.revision
      and ((t.draft is null and t.impact = o.impact) or (
        t.draft is not null and o.impact->'dependent' = 'false'::jsonb
        and o.derived_status = t.draft->>'status'
        and o.parent_resume_id is not distinct from (t.draft->>'parentResumeId')::uuid
      ))
      and not exists (
        select 1 from public.resume_shares s
        where s.resume_id = o.resume_id and s.user_id is distinct from p_owner
      )
      and not exists (
        select 1 from public.resume_config_versions v
        join public.resume_shares s on s.version_id = v.id or s.source_version_id = v.id
        where v.resume_id = o.resume_id and s.resume_id is distinct from o.resume_id
      )
  ), blocked(resume_id) as (
    -- 若选中的子稿无法删除，也不能通过删除选中的父稿间接重置其来源或生成状态。
    select o.resume_id from owned o
    where not exists (select 1 from eligible e where e.resume_id = o.resume_id)
    union
    select o.parent_resume_id from owned o join blocked b on o.resume_id = b.resume_id
    where o.parent_resume_id is not null
  )
  select array(select resume_id from eligible except select resume_id from blocked) into matched;

  -- 分享要求目标版本存在，先只删除本次核对通过的分享，再由删除简历级联版本和评论。
  delete from public.resume_shares where user_id = p_owner and resume_id = any(matched);

  with deleted as (
    delete from public.resume_config where user_id = p_owner and resume_id = any(matched)
      returning resume_id
  )
  select array(select resume_id from deleted) into removed;

  if cardinality(removed) <> cardinality(matched) then
    raise exception 'resume_deletion_conflict' using errcode = 'PS409';
  end if;

  select jsonb_agg(jsonb_build_object(
    'id', item->>'id',
    'status', case when (item->>'id')::uuid = any(removed) then 'removed'
                   when (item->>'id')::uuid = any(ids) then 'changed'
                   else 'unavailable' end
  )) into receipts
  from jsonb_array_elements(p_targets) item;

  return receipts;
end;
$$;

revoke all on function public.delete_confirmed_resumes(uuid,jsonb) from public, anon, authenticated;
grant execute on function public.delete_confirmed_resumes(uuid,jsonb) to authenticated;
revoke delete on public.resume_config from public, anon, authenticated;

commit;
