begin;

-- 投递日期、渠道和备注可以分别更正。编辑原件不改变这三项，也不能让旧详情覆盖其他人的修改。
create or replace function public.update_job_submission_details(
  p_user_id uuid,p_id uuid,p_input jsonb,p_reason text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  submission public.job_submissions%rowtype;
  expected jsonb := p_input->'expected';
  original jsonb;
  corrected jsonb;
  field text;
begin
  if jsonb_typeof(expected) is distinct from 'object'
     or not (expected ?& array['submittedOn','channel','note'])
     or not (p_input ?& array['submittedOn','channel','note'])
     or nullif(btrim(p_reason),'') is null then
    raise exception 'submission_details_changed' using errcode = 'PS409';
  end if;

  perform 1 from public.tracker_companies where id = (
    select c.tracker_company_id from public.company c
    join public.job_submissions s on s.job_id = c.id
    where s.id = p_id and c.user_id = p_user_id and s.user_id = p_user_id
  ) for update;
  perform 1 from public.company where user_id = p_user_id and id = (
    select job_id from public.job_submissions where id = p_id and user_id = p_user_id
  ) for update;
  if not found then raise exception 'submission_not_found' using errcode = '42501'; end if;
  select * into submission from public.job_submissions
  where id = p_id and user_id = p_user_id and is_primary for update;
  if not found then raise exception 'submission_not_found' using errcode = '42501'; end if;

  original := jsonb_build_object('submittedOn',submission.submitted_on,'channel',submission.channel,'note',submission.note);
  corrected := original;
  foreach field in array array['submittedOn','channel','note'] loop
    if p_input->field is not distinct from expected->field then continue; end if;
    if original->field is distinct from expected->field
       and original->field is distinct from p_input->field then
      raise exception 'submission_details_changed' using errcode = 'PS409';
    end if;
    corrected := jsonb_set(corrected, array[field], p_input->field);
  end loop;
  if corrected = original then return public.submission_public_summary(submission); end if;

  insert into public.job_submission_revisions(user_id,submission_id,reason,before_snapshot)
  values(p_user_id,p_id,p_reason,to_jsonb(submission));
  update public.job_submissions set submitted_on = (corrected->>'submittedOn')::date,
    channel = corrected->>'channel', note = corrected->>'note'
  where id = p_id returning * into submission;
  update public.company set stage_details = stage_details, updated_at = clock_timestamp()
    where id = submission.job_id;
  return public.submission_public_summary(submission);
end;
$$;
revoke all on function public.update_job_submission_details(uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.update_job_submission_details(uuid,uuid,jsonb,text) to service_role;

commit;
