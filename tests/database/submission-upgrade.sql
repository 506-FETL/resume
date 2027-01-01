-- 未刷新的旧页面可能重发同一文件。保留旧操作号供它核对，但不继续写回执。
create temporary table submission_upgrade(
  owner_id uuid, job_id uuid, submission_id uuid, operation_id uuid, input jsonb, material jsonb
) on commit drop;

do $prepare$
declare
  own uuid := gen_random_uuid();
  company_id uuid := gen_random_uuid();
  job uuid := gen_random_uuid();
  submission uuid := gen_random_uuid();
  op uuid := gen_random_uuid();
  path text := own::text || '/' || submission::text || '/fixture.pdf';
  material jsonb := jsonb_build_object('kind','file','path',path,'name','fixture.pdf',
    'mime','application/pdf','hash',repeat('a',64),'size',1);
  correction jsonb := jsonb_build_object('operationId',op,'expectedSupplementedAt',null);
begin
  insert into auth.users(id) values (own);
  insert into public.tracker_companies(id,user_id,name) values (company_id,own,'旧公司');
  insert into public.company(id,user_id,tracker_company_id,company,position,location)
    values (job,own,company_id,'旧公司','设计','上海');
  insert into storage.objects values ('job-submission-materials',path);
  grant usage on schema storage to service_role;
  grant select on storage.objects to service_role;
  set local role service_role;
  perform public.save_job_submission_material(own,submission,job,
    '{"submittedOn":"2026-12-15","expectedWorkflowRevision":0}',material,false,false,'');
  perform public.save_job_submission_material(own,submission,job,correction,material,true,true,'核对原件');
  reset role;
  insert into submission_upgrade values (own,job,submission,op,correction,material);
end
$prepare$;
