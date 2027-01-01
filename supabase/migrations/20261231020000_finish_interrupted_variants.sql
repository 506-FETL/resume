BEGIN;
-- release: maintenance

-- 新版只保存生成完成的副本，旧版中断的任务不会再继续。
UPDATE public.resume_config SET derived_status = 'failed'
WHERE derived_status = 'generating';

COMMIT;
