-- 公司档案和职位摘要共用一个标志。只返回受影响的字段，保留职位原有的编辑记录。
create function public.update_tracker_company_logo(p_company_id uuid, p_logo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  saved_logo text;
  changed jsonb;
begin
  if owner_id is null then
    raise exception 'unauthorized' using errcode='42501';
  end if;
  if p_logo is null or not (
    p_logo = 'none' or
    (length(p_logo) <= 260 and p_logo ~ '^domain:([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$') or
    (length(p_logo) <= 16384 and p_logo ~ '^data:image/(webp|png);base64,[a-zA-Z0-9+/]+={0,2}$')
  ) then
    raise exception 'invalid_company_logo' using errcode='22023';
  end if;

  update public.tracker_companies
    set logo = p_logo, updated_at = now()
    where id = p_company_id and user_id = owner_id
    returning logo into saved_logo;
  if not found then
    raise exception 'company_not_found' using errcode='42501';
  end if;

  with updated as (
    update public.company
      set company_logo = saved_logo
      where tracker_company_id = p_company_id and user_id = owner_id
        and company_logo is distinct from saved_logo
      returning id, updated_at
  )
  select jsonb_object_agg(id, updated_at) into changed from updated;

  return jsonb_build_object('logo', saved_logo, 'changes', coalesce(changed, '{}'::jsonb));
end;
$$;

revoke all on function public.update_tracker_company_logo(uuid, text) from public, anon;
grant execute on function public.update_tracker_company_logo(uuid, text) to authenticated;
