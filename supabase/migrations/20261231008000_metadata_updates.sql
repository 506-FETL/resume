BEGIN;
-- release: maintenance

-- 普通字段直接按 RLS 更新。历史版本关联岗位仍由 validate_resume_version_job_owner 校验。
GRANT UPDATE (display_name,description) ON public.resume_config TO authenticated;
GRANT UPDATE (version_name,description,milestone_name,tags,company_id,submitted_at)
  ON public.resume_config_versions TO authenticated;
DROP FUNCTION public.edit_resume_library_metadata(uuid,jsonb,jsonb),
              public.edit_resume_version_metadata(uuid,bigint,jsonb,jsonb);
COMMIT;
