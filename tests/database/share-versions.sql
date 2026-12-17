do $test$
declare
  own uuid := gen_random_uuid();
  other uuid := gen_random_uuid();
  resume uuid := gen_random_uuid();
  alt uuid := gen_random_uuid();
  frozen bigint;
  active bigint;
  foreign_version bigint;
  created uuid;
  mode text;
  result record;
  phone boolean;
  email boolean;
  comments boolean;
begin
  insert into auth.users (id) values (own), (other);
  insert into public.resume_config (user_id,resume_id) values (own,resume),(other,alt);
  select current_version_id into active from public.resume_config where resume_id = resume;
  insert into public.resume_config_versions (user_id,resume_id,snapshot,status,projection_reference_date)
    values (own,resume,'{}','frozen',current_date) returning id into frozen;
  insert into public.resume_config_versions (user_id,resume_id,snapshot,status,projection_reference_date)
    values (other,alt,'{}','frozen',current_date) returning id into foreign_version;
  perform set_config('request.jwt.claim.sub',own::text,true);
  set local role authenticated;
  foreach mode in array array['review', 'showcase', 'application'] loop
    created := public.create_resume_share_release(
      resume, repeat(md5(mode),2), frozen, '{"v":2}', '{}', '工作简历',
      'history', frozen, 2, '存档', now(), '{"nodes":[]}', repeat('a',64),
      current_date, 1, null, null, mode, true, true, true, true
    );
    select s.id, s.source_kind, s.allow_comments, s.is_active, s.version_id
      into result
      from public.resume_shares s where s.id = created;
    if not found or result.version_id <> frozen or result.source_kind <> 'history'
      or not result.allow_comments or not result.is_active then
      raise exception '版本或评论权限错误 %', mode;
    end if;
    begin
      perform public.publish_resume_share_release(
        created, active, '{}', '{}', '工作简历', 'current', null, null, null,
        null, '{"nodes":[]}', repeat('a',64), current_date, 1
      );
      if mode = 'application' then raise exception '投递发布了当前版本'; end if;
    exception when raise_exception then
      if sqlerrm <> '正式投递分享必须固定历史版本' or mode <> 'application' then raise; end if;
    end;
    if not exists (
      select from public.resume_shares where id = created
        and source_kind = case when mode = 'application' then 'history' else 'current' end
    ) then
      raise exception '切换到当前内容后版本不符 %', mode;
    end if;
    perform public.publish_resume_share_release(
      created, frozen, '{}', '{}', '工作简历', 'history', frozen, 2, '存档',
      now(), '{"nodes":[]}', repeat('a',64), current_date, 1
    );
  end loop;
  -- 未设置用途的旧分享继续支持两种来源。
  created := public.create_resume_share_release(
    resume, repeat('b', 64), active, '{}', '{}', '旧链接',
    'current', null, null, null, null, '{"nodes":[]}', repeat('a', 64),
    current_date, 1, null, null, null, true, true, true, true
  );
  perform public.publish_resume_share_release(
    created, frozen, '{}', '{}', '旧链接', 'history', frozen, 2, '存档',
    now(), '{"nodes":[]}', repeat('a', 64), current_date, 1
  );
  if not exists (
    select from public.resume_shares where id = created
      and purpose is null and source_kind = 'history' and version_id = frozen
  ) then
    raise exception '旧链接更换版本后用途或来源有误';
  end if;

  reset role;
  for phone, email, comments in
    select * from unnest(array[true,false]) p
      cross join unnest(array[true,false]) e cross join unnest(array[true,false]) c
  loop
    update public.resume_shares set show_phone=phone, show_email=email, allow_comments=comments where resume_id=resume;
    if exists(select from public.resume_shares where resume_id=resume
      and (show_phone,show_email,allow_comments) is distinct from (phone,email,comments)) then
      raise exception '开关互相覆盖 %, %, %', phone, email, comments;
    end if;
  end loop;
  begin
    update public.resume_shares set purpose='review' where resume_id=resume and purpose='application';
    raise exception '用途被更改';
  exception when raise_exception then
    if sqlerrm <> '分享用途不能修改，请创建新的链接' then raise; end if;
  end;
  foreach frozen in array array[active,foreign_version] loop
    begin
      update public.resume_shares set source_version_id=frozen, version_id=frozen
        where resume_id=resume and purpose='review';
      raise exception '非本人或非冻结版本可被分享';
    exception when raise_exception then
      if sqlerrm <> '请选择这份简历已保存的历史版本' then raise; end if;
    end;
  end loop;
end
$test$;
