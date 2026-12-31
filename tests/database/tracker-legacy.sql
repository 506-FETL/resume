-- 未指定主记录的旧岗位有多个原件，其中一份还带更正历史。
do $legacy$
declare
  old submission_upgrade%rowtype;
  job uuid := gen_random_uuid();
  original uuid := gen_random_uuid();
begin
  select * into strict old from submission_upgrade;
  insert into public.company(id,user_id,tracker_company_id,company,position,location,status,stage_details,activities)
    select job,user_id,tracker_company_id,company,'旧岗位',location,'rejected','[{"stage":"rejected"}]',
      '[{"type":"status_change","label":"推进到「筛选中」"},
        {"type":"status_change","label":"推进到「面试中」","to_stage":"applied"},
        {"type":"note","label":"推进到「已录用」"},
        {"type":"status_change","label":"推进到「已结束」","note":"结束于：面试中"}]'
    from public.company where id=old.job_id;
  insert into public.job_submissions(id,user_id,job_id,material_kind,note,created_at) values
    (original,old.owner_id,job,'pending','原版',now()-interval '1 day'),
    (gen_random_uuid(),old.owner_id,job,'pending','最新版',now()),
    (gen_random_uuid(),old.owner_id,old.job_id,'pending','手选之后的记录',now()+interval '1 minute');
  insert into public.job_submission_revisions(user_id,submission_id,reason,before_snapshot)
    select user_id,id,'更正',to_jsonb(s) from public.job_submissions s where id=original;
end
$legacy$;
