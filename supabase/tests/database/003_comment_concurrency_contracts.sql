BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT extensions.plan(12);

SELECT extensions.ok(
  to_regclass('public.resume_comment_requests') IS NULL
  AND (SELECT indisunique FROM pg_index WHERE indexrelid='public.resume_comments_client_request'::regclass),
  'comment creation uses a unique request key on the comment itself'
);

SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1 FROM generate_series(1, 10)
    WHERE public.check_resume_comment_rate_limit('anonymous:limit-test','',NULL,NULL) <> 0
  )
  AND public.check_resume_comment_rate_limit('user:limit-test','',NULL,NULL) = 0,
  'the first ten anonymous comments and a separate user are allowed'
);
SELECT extensions.ok(
  public.check_resume_comment_rate_limit('anonymous:limit-test','',NULL,NULL) > 0,
  'the next anonymous message is blocked'
);

SELECT extensions.ok(
  (SELECT proconfig @> ARRAY['lock_timeout=3s']::text[] FROM pg_catalog.pg_proc
    WHERE oid='public.sync_live_resume_share_document(uuid,timestamptz,uuid,bigint,uuid,jsonb,jsonb,text,integer,date,jsonb)'::regprocedure),
  'document projection bounds its wait for the working copy'
);

SELECT extensions.ok(
  position(
    'check_resume_comment_rate_limit' IN pg_catalog.pg_get_functiondef(
      'public.execute_resume_comment_mutation_v1(text,uuid,text,uuid,text,uuid,jsonb,text,uuid)'::regprocedure
    )
  ) < position(
    'INSERT INTO public.resume_comment_threads' IN pg_catalog.pg_get_functiondef(
      'public.execute_resume_comment_mutation_v1(text,uuid,text,uuid,text,uuid,jsonb,text,uuid)'::regprocedure
    )
  ),
  'comment mutation checks the rate limit before writing the thread'
);

SELECT extensions.ok(
  pg_catalog.pg_get_functiondef(
    'public.execute_resume_comment_mutation_v1(text,uuid,text,uuid,text,uuid,jsonb,text,uuid)'::regprocedure
  ) NOT LIKE '%public.resume_comment_read_states%',
  'writing a comment cannot move the scope read cursor'
);

SELECT extensions.ok(
  EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS functions
    WHERE functions.oid =
      'public.execute_resume_comment_mutation_v1(text,uuid,text,uuid,text,uuid,jsonb,text,uuid)'::regprocedure
      AND functions.proconfig @> ARRAY['lock_timeout=3s']::text[]
  ),
  'aggregated mutation keeps the bounded comment lock timeout'
);

SELECT extensions.ok(
  pg_catalog.pg_get_functiondef(
    'public.mark_resume_comment_read(uuid,uuid,text,uuid,bigint)'::regprocedure
  ) NOT LIKE '%resume_comment_requests%',
  'read cursors are monotone without request receipts'
);

SELECT extensions.ok(
  pg_catalog.pg_get_functiondef(
    'private.resolve_resume_comment_bootstrap_access_v1(text,uuid,uuid,uuid,bigint,uuid,uuid,text,text,text,uuid,text)'::regprocedure
  ) LIKE '%p_access_kind = ''collaborator''%',
  'collaborator bootstrap remains available behind the Edge boundary'
);

SELECT extensions.ok(
  to_regclass('public.resume_comment_collaboration_sessions') IS NOT NULL
  AND to_regclass('public.resume_comment_collaboration_members') IS NOT NULL
  AND to_regclass('public.resume_comment_collaboration_member_leases') IS NULL,
  'collaboration uses sessions and current members only'
);

SELECT extensions.ok(
  to_regprocedure('public.sync_resume_version_comment_document_pre_lock_order_v1(uuid,bigint,uuid,jsonb,jsonb,text,integer,date,jsonb,text,uuid)') IS NULL
  AND to_regprocedure('public.execute_resume_version_comment_write_pre_request_lock_v1(text,uuid,text,uuid,text,uuid,jsonb)') IS NULL,
  'service role cannot bypass the canonical wrappers'
);

SELECT extensions.ok(
  to_regprocedure('public.check_ai_quota(uuid,integer)') IS NULL
  AND to_regprocedure('public.consume_ai_credits(uuid,integer,text)') IS NULL
  AND to_regprocedure('public.switch_resume_template(uuid,uuid,jsonb)') IS NULL
  AND to_regprocedure('public.cleanup_expired_sessions()') IS NULL,
  'obsolete privileged functions are absent'
);

SELECT * FROM extensions.finish();

ROLLBACK;
