begin;
-- release: maintenance

-- 投递原件和进度已由 save_job_submission_material 一起提交。
drop function public.save_job_submission(uuid,uuid,uuid,jsonb,jsonb,boolean);
drop function public.update_tracker_company_logo(uuid,text);

-- 正文与历史版本使用同一个版本评论范围。
drop function public.ensure_resume_working_comment_scope(uuid,uuid,jsonb,text,date);
drop function public.ensure_resume_history_comment_scope(uuid,bigint,jsonb,text,date);
drop function public.ensure_resume_share_release_comment_scope(uuid,jsonb,text,date);
drop function public.sync_resume_working_comment_document(uuid,jsonb,text,integer,date);
drop function public.delete_resume_history_version_with_comments(bigint,uuid);

-- 工作台和分享页只读当前摘要与卡片。
drop function public.get_dashboard_ats_assessments(uuid,integer,integer,text[],text[]);
drop function public.get_share_management_counts(text,uuid[],text,integer);
drop function private.share_management_page_keys(text,uuid[],text,integer);

commit;
