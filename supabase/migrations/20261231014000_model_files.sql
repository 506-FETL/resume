begin;
-- release: maintenance
drop function public.claim_experience_model_file(uuid,text,uuid);
delete from public.experience_model_files where file_id is null;
alter table public.experience_model_files
  drop column lease_id, drop column lease_until,
  alter column file_id set not null, alter column expires_at set not null;
commit;
