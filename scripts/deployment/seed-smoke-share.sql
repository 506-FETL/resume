-- 仅用于合成验收账户。调用方在事务中指定 auth.uid()，已有分享时停止。
-- 创建和停用在同一语句完成，其他会话看不到启用状态，也不输出链接。
do $sample$
declare
  owner_id uuid := auth.uid();
  frozen record;
  card jsonb;
  disabled jsonb;
begin
  select resume_id, id, projection_reference_date, document_revision into strict frozen
  from public.resume_config_versions
  where user_id = owner_id and status = 'frozen';

  if exists (select from public.resume_shares where user_id = owner_id) then
    raise exception '验收账户已有分享，请先核对现有样本';
  end if;

  card := public.create_share_once(owner_id, jsonb_build_object(
    'p_operation_id', gen_random_uuid(),
    'p_resume_id', frozen.resume_id, 'p_version_id', frozen.id,
    'p_source_kind', 'history', 'p_purpose', 'review',
    'p_projection_reference_date', frozen.projection_reference_date,
    'p_expected_document_revision', frozen.document_revision,
    'p_token', encode(extensions.gen_random_bytes(32), 'hex'),
    'p_display_name', '发布验收', 'p_snapshot', '{}'::jsonb,
    'p_template_manifest', '{}'::jsonb, 'p_anchor_document', '{"nodes":[]}'::jsonb,
    'p_document_hash', repeat('a', 64),
    'p_show_phone', false, 'p_show_email', false, 'p_allow_comments', false
  ), null)->'record';

  set local role authenticated;
  disabled := public.change_share_state(
    (card->>'id')::uuid, (card->>'settings_revision')::bigint, 'disable'
  );
  if disabled->'is_active' is distinct from 'false'::jsonb then
    raise exception '测试分享未停用';
  end if;
  reset role;
end
$sample$;
