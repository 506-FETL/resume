begin;

-- 生成前与真正新增副本时使用同一份父链判定。根稿深度为 0，最多派生到第 5 层。
create function public.assert_resume_derivation(p_parent uuid)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  ancestor uuid := p_parent;
  depth integer := 0;
begin
  if ancestor is null then raise exception 'variant_parent_unavailable'; end if;

  loop
    select parent_resume_id into ancestor
    from public.resume_config
    where resume_id = ancestor and user_id = auth.uid()
      and (depth > 0 or derived_status is null or derived_status = 'ready');

    if not found then raise exception 'variant_parent_unavailable'; end if;
    exit when ancestor is null;

    depth := depth + 1;
    if depth >= 5 then raise exception 'variant_depth_limit'; end if;
  end loop;
end;
$$;

revoke all on function public.assert_resume_derivation(uuid) from public, anon;
grant execute on function public.assert_resume_derivation(uuid) to authenticated;

create function private.check_resume_derivation()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  -- 父稿被删除时外键会清空引用。已有副本没有重新挂到另一份父稿的业务动作。
  if tg_op = 'UPDATE' then
    if new.parent_resume_id is not distinct from old.parent_resume_id then
      if new.derived_status is not distinct from old.derived_status then return new; end if;
      if new.parent_resume_id is not null and (
        (old.derived_status = 'failed' and new.derived_status = 'generating')
        or (old.derived_status = 'generating' and new.derived_status in ('ready','failed'))
      ) then return new; end if;
      raise exception 'invalid_variant_transition';
    end if;
    if new.parent_resume_id is not null or exists (
      select 1 from public.resume_config where resume_id = old.parent_resume_id
    ) then
      raise exception 'variant_parent_changed';
    end if;
    if old.derived_status = 'generating' then
      new.derived_status := 'failed';
      new.description := '派生失败：源简历已删除';
    end if;
    return new;
  end if;
  if new.parent_resume_id is null then
    if new.derived_status = 'generating' then raise exception 'variant_parent_unavailable'; end if;
    return new;
  end if;

  perform public.assert_resume_derivation(new.parent_resume_id);
  return new;
end;
$$;

revoke all on function private.check_resume_derivation() from public, anon, authenticated;
create trigger check_resume_derivation
before insert or update of parent_resume_id, derived_status on public.resume_config
for each row execute function private.check_resume_derivation();

commit;
