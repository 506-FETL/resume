begin;
-- release: maintenance

-- 重新发布直接返回已锁定链接的公开字段，免去客户端再查一次可能已变化的链接。
drop function public.publish_share_revision;
create function public.publish_share_revision(
  p_expected_revision bigint, p_share_id uuid, p_version_id bigint, p_snapshot jsonb,
  p_template_manifest jsonb, p_display_name text, p_source_kind text,
  p_source_version_id bigint, p_source_version_no integer, p_source_version_label text,
  p_source_version_created_at timestamptz, p_anchor_document jsonb, p_document_hash text,
  p_projection_reference_date date, p_expected_document_revision bigint
) returns table(release_id uuid, release_no integer, scope_id uuid, record jsonb)
language plpgsql security definer set search_path = '' set lock_timeout = '3s' as $$
begin
  select p.release_id,p.release_no,p.scope_id into strict release_id,release_no,scope_id
  from private.publish_share_revision(
    auth.uid(),p_expected_revision,p_share_id,p_version_id,p_snapshot,p_template_manifest,
    p_display_name,p_source_kind,p_source_version_id,p_source_version_no,p_source_version_label,
    p_source_version_created_at,p_anchor_document,p_document_hash,p_projection_reference_date,
    p_expected_document_revision
  ) p;

  select jsonb_build_object(
    'id', s.id, 'resume_id', s.resume_id, 'user_id', s.user_id, 'token', s.token,
    'settings_revision', s.settings_revision, 'label', s.label, 'is_active', s.is_active, 'has_password', s.has_password,
    'expires_at', s.expires_at, 'view_count', s.view_count, 'last_viewed_at', s.last_viewed_at,
    'created_at', s.created_at, 'updated_at', s.updated_at, 'current_release_id', s.current_release_id,
    'allow_comments', s.allow_comments, 'purpose', s.purpose, 'show_phone', s.show_phone,
    'show_email', s.show_email, 'archived_at', s.archived_at, 'version_id', s.version_id,
    'version', jsonb_build_object('id', v.id, 'document_revision', v.document_revision),
    'current_release', jsonb_build_object('id', r.id, 'release_no', r.release_no,
      'display_name', r.display_name, 'source_kind', r.source_kind, 'source_version_id', r.source_version_id,
      'source_version_no', r.source_version_no, 'source_version_label', r.source_version_label,
      'source_version_created_at', r.source_version_created_at, 'created_at', r.created_at)
  ) INTO STRICT record
  FROM public.resume_shares s
  JOIN public.resume_config_versions v ON v.id = s.version_id
  JOIN public.resume_share_releases r ON r.id = s.current_release_id
  WHERE s.id=p_share_id AND s.user_id=auth.uid();
  return next;
end;
$$;
revoke all on function public.publish_share_revision from public,anon,service_role;
grant execute on function public.publish_share_revision to authenticated;
commit;
