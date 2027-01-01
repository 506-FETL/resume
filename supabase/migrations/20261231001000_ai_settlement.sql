begin;
-- release: maintenance
-- 额度已在调用模型前预扣。结算事务记录实际完成或中断状态，重复请求不再次扣款。
drop function public.mark_ai_request_delivery_started(uuid,uuid,text);

CREATE OR REPLACE FUNCTION public.settle_ai_credit_request(
  p_request_id uuid,
  p_user_id uuid,
  p_delivery_state text,
  p_prompt_tokens integer DEFAULT NULL,
  p_completion_tokens integer DEFAULT NULL,
  p_total_tokens integer DEFAULT NULL,
  p_finish_reason text DEFAULT NULL,
  p_upstream_request_id text DEFAULT NULL,
  p_failure_code text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_request public.ai_credit_requests%ROWTYPE;
BEGIN
  IF p_delivery_state NOT IN ('completed', 'partial') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid settlement delivery state';
  END IF;
  IF (p_prompt_tokens IS NOT NULL AND p_prompt_tokens < 0)
     OR (p_completion_tokens IS NOT NULL AND p_completion_tokens < 0)
     OR (p_total_tokens IS NOT NULL AND p_total_tokens < 0) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'usage must be non-negative';
  END IF;
  IF p_finish_reason IS NOT NULL AND pg_catalog.length(p_finish_reason) > 64 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'finish reason is too long';
  END IF;
  IF p_upstream_request_id IS NOT NULL AND pg_catalog.length(p_upstream_request_id) > 200 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'upstream request id is too long';
  END IF;
  IF p_failure_code IS NOT NULL AND p_failure_code !~ '^[a-z][a-z0-9_]{0,63}$' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'invalid failure code';
  END IF;

  SELECT *
  INTO v_request
  FROM public.ai_credit_requests
  WHERE request_id = p_request_id
  FOR UPDATE;

  IF NOT FOUND OR v_request.user_id IS DISTINCT FROM p_user_id THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'request_not_found');
  END IF;
  IF v_request.state = 'settled' THEN
    RETURN pg_catalog.jsonb_build_object(
      'ok', true,
      'state', v_request.state,
      'delivery_state', v_request.delivery_state,
      'replayed', true
    );
  END IF;
  IF v_request.state <> 'pending' THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'error', 'invalid_request_state');
  END IF;
  UPDATE public.ai_credit_requests
  SET state = 'settled',
      delivery_state = p_delivery_state,
      upstream_request_id = coalesce(p_upstream_request_id, upstream_request_id),
      upstream_accepted_at = coalesce(upstream_accepted_at, pg_catalog.now()),
      delivery_started_at = coalesce(delivery_started_at, pg_catalog.now()),
      prompt_tokens = p_prompt_tokens,
      completion_tokens = p_completion_tokens,
      total_tokens = p_total_tokens,
      finish_reason = p_finish_reason,
      failure_code = p_failure_code,
      finalized_at = pg_catalog.now()
  WHERE request_id = p_request_id
  RETURNING * INTO v_request;

  RETURN pg_catalog.jsonb_build_object(
    'ok', true,
    'state', v_request.state,
    'delivery_state', v_request.delivery_state,
    'replayed', false
  );
END;
$$;

commit;
