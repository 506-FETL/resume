begin;
-- release: maintenance

-- 新建与换版共用同一份链接信息，永远不返回密码摘要和正文。
create function private.share_publication_record(p_owner_id uuid, link uuid)
returns jsonb language sql security invoker set search_path = '' as $$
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
  )
  FROM public.resume_shares s
  JOIN public.resume_config_versions v ON v.id = s.version_id
  JOIN public.resume_share_releases r ON r.id = s.current_release_id
  WHERE s.id=link AND s.user_id=p_owner_id;
$$;
revoke all on function private.share_publication_record from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.create_share_once(p_owner_id uuid, p_command jsonb, p_password_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '3s'
AS $$
DECLARE
  resume uuid := (p_command->>'p_resume_id')::uuid;
  job uuid := (p_command->>'p_job_id')::uuid;
  operation uuid := (p_command->>'p_operation_id')::uuid;
  source text := p_command->>'p_source_kind';
  version bigint := (p_command->>'p_version_id')::bigint;
  projection date := (p_command->>'p_projection_reference_date')::date;
  details jsonb := p_command->'p_freeze';
  frozen public.resume_config_versions%ROWTYPE;
  publication public.resume_shares%ROWTYPE;
  link uuid;
BEGIN
  IF operation IS NULL OR source IS NULL OR source NOT IN ('freeze','history','current')
      OR projection IS NULL OR NOT isfinite(projection)
      OR btrim(p_password_hash) = '' OR char_length(p_command->>'p_label') > 120 THEN
    RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='invalid share command';
  END IF;
  IF p_owner_id IS NULL OR (auth.uid() IS NOT NULL AND auth.uid() <> p_owner_id) THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='invalid share owner';
  END IF;
  PERFORM 1 FROM public.resume_config WHERE resume_id=resume AND user_id=p_owner_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='resume not accessible';
  END IF;
  -- 同一操作只返回首次生成的链接。重试不再冻结、改密码或发布新的批次。
  SELECT id INTO link FROM public.resume_shares
  WHERE user_id = p_owner_id AND creation_operation_id = operation AND resume_id = resume;
  IF NOT FOUND THEN
    IF job IS NOT NULL THEN
      PERFORM 1 FROM public.company
        WHERE id=job AND user_id=p_owner_id AND resume_id=resume FOR SHARE;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='job does not match resume';
      END IF;
    END IF;

    IF source = 'freeze' THEN
      IF jsonb_typeof(details->'snapshot') IS DISTINCT FROM 'object'
         OR nullif(btrim(details->>'versionName'),'') IS NULL THEN
        RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='invalid freeze command';
      END IF;
      INSERT INTO public.resume_config_versions
        (user_id,resume_id,version_name,company_id,snapshot,status,projection_reference_date)
      VALUES (p_owner_id,resume,details->>'versionName',job,details->'snapshot','frozen',projection)
      RETURNING * INTO frozen;
      version := frozen.id;
    ELSIF source = 'history' THEN
      SELECT * INTO frozen FROM public.resume_config_versions
        WHERE id=version AND resume_id=resume AND user_id=p_owner_id FOR SHARE;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING ERRCODE='42501', MESSAGE='resume version not accessible';
      END IF;
    END IF;

    INSERT INTO public.resume_shares (
      creation_operation_id,resume_id,user_id,token,label,display_name,snapshot,template_manifest,expires_at,purpose,
      show_phone,show_email,allow_comments,version_id,source_kind,source_version_id,
      source_version_no,source_version_label,source_version_created_at,is_active,password_hash
    ) VALUES (
      operation,resume,p_owner_id,p_command->>'p_token',p_command->>'p_label',p_command->>'p_display_name',
      p_command->'p_snapshot',p_command->'p_template_manifest',(p_command->>'p_expires_at')::timestamptz,
      p_command->>'p_purpose',(p_command->>'p_show_phone')::boolean,(p_command->>'p_show_email')::boolean,
      (p_command->>'p_allow_comments')::boolean,version,CASE WHEN source='freeze' THEN 'history' ELSE source END,
      frozen.id,frozen.version_no,frozen.version_name,frozen.created_at,true,p_password_hash
    ) RETURNING * INTO publication;
    link := publication.id;

    PERFORM private.publish_share_revision(
      p_owner_id,publication.settings_revision,link,version,publication.snapshot,publication.template_manifest,
      publication.display_name,publication.source_kind,publication.source_version_id,publication.source_version_no,
      publication.source_version_label,publication.source_version_created_at,
      p_command->'p_anchor_document',p_command->>'p_document_hash',projection,
      CASE WHEN source='freeze' THEN frozen.document_revision ELSE (p_command->>'p_expected_document_revision')::bigint END
    );
  END IF;

  RETURN jsonb_build_object('record',private.share_publication_record(p_owner_id,link),'replayed',publication.id IS NULL);
END;
$$;

drop function public.publish_share_revision;
create function public.publish_share_revision(
  p_expected_revision bigint, p_share_id uuid, p_version_id bigint, p_snapshot jsonb,
  p_template_manifest jsonb, p_display_name text, p_source_kind text,
  p_anchor_document jsonb, p_document_hash text,
  p_projection_reference_date date, p_expected_document_revision bigint
) returns table(release_id uuid, release_no integer, scope_id uuid, record jsonb)
language plpgsql security definer set search_path = '' set lock_timeout = '3s' as $$
declare
  frozen public.resume_config_versions%rowtype;
begin
  if p_source_kind = 'history' then
    select id, version_no, version_name, created_at
      into frozen.id, frozen.version_no, frozen.version_name, frozen.created_at
    from public.resume_config_versions
    where id=p_version_id and user_id=auth.uid();
  end if;
  select p.release_id,p.release_no,p.scope_id into strict release_id,release_no,scope_id
  from private.publish_share_revision(
    auth.uid(),p_expected_revision,p_share_id,p_version_id,p_snapshot,p_template_manifest,
    p_display_name,p_source_kind,frozen.id,frozen.version_no,frozen.version_name,frozen.created_at,
    p_anchor_document,p_document_hash,p_projection_reference_date,
    p_expected_document_revision
  ) p;

  record := private.share_publication_record(auth.uid(),p_share_id);
  return next;
end;
$$;
revoke all on function public.publish_share_revision from public,anon,service_role;
grant execute on function public.publish_share_revision to authenticated;
commit;
