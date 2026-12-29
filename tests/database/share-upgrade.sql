-- 升级时，一位用户的冻结请求已完成，另一条当前稿分享还在等设密。
create temporary table share_upgrade(
  owner_id uuid, resume_id uuid, operation_id uuid, frozen_id bigint,
  activation_id uuid, pending_link uuid
) on commit drop;

do $prepare$
declare
  own uuid := gen_random_uuid();
  resume uuid := gen_random_uuid();
  op uuid := gen_random_uuid();
  activation uuid := gen_random_uuid();
  link uuid;
  active bigint;
  frozen bigint;
begin
  insert into auth.users(id) values (own);
  insert into public.resume_config(user_id,resume_id) values (own,resume);
  select current_version_id into strict active from public.resume_config where resume_id=resume;
  perform set_config('request.jwt.claim.sub', own::text, true);
  set local role authenticated;
  select id into strict frozen from public.freeze_share_version_tracked(
    own,resume,op,'旧投递',null,'{}',current_date,null,'旧简历'
  );
  link := public.create_resume_share_release_tracked(
    own,activation,null,false,resume,repeat('9',64),active,'{}','{}','旧链接',
    'current',null,null,null,null,'{"nodes":[]}',repeat('9',64),
    current_date,1,null,null,null,true,true,true,false
  );
  reset role;
  insert into share_upgrade values (own,resume,op,frozen,activation,link);
end
$prepare$;
