BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SELECT extensions.plan(10);

SELECT extensions.ok(
  NOT EXISTS (
    SELECT FROM pg_class WHERE relnamespace='private'::regnamespace
      AND relname IN ('backend_maintenance_config','backend_maintenance_runs','backend_edge_dispatches',
        'backend_alert_state','ai_usage_daily_rollups','backend_error_events','backend_operation_metrics')
  ) AND NOT EXISTS (
    SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
      AND proname IN ('record_backend_operation','evaluate_backend_ops_alerts_v1','ack_backend_alert_delivery_v1')
  ), 'unused monitoring tables and endpoints have been retired'
);

SELECT extensions.is(
  (SELECT count(*) FROM cron.job WHERE jobname IN ('resume-backend-ops-monitor',
    'resume-backend-edge-dispatch-reconcile','resume-backend-transient-catchup')),
  0::bigint, 'retired tasks no longer run'
);
SELECT extensions.ok(
  EXISTS (SELECT FROM cron.job WHERE jobname='resume-backend-ai-reconcile'
    AND command ILIKE '%reconcile_expired_ai_credit_requests(200)%' AND active)
  AND EXISTS (SELECT FROM cron.job WHERE jobname='resume-submission-cleanup'
    AND command ILIKE '%dispatch_submission_cleanup()%')
  AND EXISTS (SELECT FROM cron.job WHERE jobname='resume-github-stars-refresh'
    AND command ILIKE '%refresh_github_stars()%')
  AND EXISTS (SELECT FROM cron.job WHERE jobname='resume-backend-transient-cleanup'
    AND command ILIKE '%cleanup_expired_data()%'),
  'credit settlement, file cleanup, star refresh and expiry jobs use the current entry points'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT FROM (VALUES ('anon'),('authenticated'),('service_role')) r(name)
    CROSS JOIN (VALUES ('private.cleanup_expired_data()'),('private.dispatch_submission_cleanup()'),
      ('private.refresh_github_stars()')) f(signature)
    WHERE has_function_privilege(r.name,f.signature,'EXECUTE')
  ), 'maintenance routines are not available through the API'
);

\ir 005_backend_maintenance/cleanup-fixtures.sql.inc
SELECT private.cleanup_expired_data();

SELECT extensions.ok(
  EXISTS (SELECT FROM public.resume_comment_collaboration_members WHERE session_id='maintenance-active-session')
  AND EXISTS (SELECT FROM public.resume_comment_collaboration_sessions WHERE session_id='maintenance-active-session'),
  'active sessions keep their members'
);
SELECT extensions.ok(
  NOT EXISTS (SELECT FROM public.resume_comment_collaboration_sessions WHERE session_id LIKE 'maintenance-expired-%')
  AND NOT EXISTS (SELECT FROM public.resume_comment_collaboration_members WHERE session_id='maintenance-expired-many'),
  'expired memberships and empty sessions are removed'
);
SELECT extensions.ok(
  NOT EXISTS (SELECT FROM public.resume_comment_rate_limits WHERE bucket_key = 'maintenance-expired-rate-limit')
  AND (SELECT count(*) FROM public.resume_comment_rate_limits WHERE bucket_key IN (
    'maintenance-blocked-rate-limit','maintenance-boundary-rate-limit'))=2,
  'active rate limits are preserved'
);
SELECT extensions.ok(
  EXISTS (SELECT FROM public.ai_credit_requests WHERE request_id='71000000-0000-4000-8000-000000000001' AND state='pending'),
  'cleanup never drops an outstanding AI reservation'
);
SELECT extensions.ok(
  NOT EXISTS (SELECT FROM public.ai_credit_requests WHERE request_id='71000000-0000-4000-8000-000000000002'),
  'finalized AI records expire after the audit period'
);
SELECT public.reconcile_expired_ai_credit_requests(200);
SELECT extensions.ok(
  EXISTS (SELECT FROM public.ai_credit_requests WHERE request_id='71000000-0000-4000-8000-000000000001' AND state='released'),
  'direct reconciliation releases an expired request without delivery'
);
SELECT * FROM extensions.finish();
ROLLBACK;
