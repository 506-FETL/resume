import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { Client } from 'pg'

export async function installSubmissionWorkflow(client: Client) {
  // 隔离库不安装存储服务，仅提供迁移声明存储策略所需的表。岗位、投递、模板和触发器均用真实迁移。
  await client.query(`
    GRANT USAGE ON SCHEMA private TO authenticated;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (
      id text PRIMARY KEY, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]
    );
    CREATE TABLE storage.objects (bucket_id text, name text);
    -- 用事务内表观察调度，不启动定时任务，也不发出 HTTP 请求。
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$SELECT current_user::text$$;
    CREATE SCHEMA vault;
    CREATE SCHEMA net;
    CREATE TABLE vault.decrypted_secrets(name text, decrypted_secret text);
    CREATE TABLE net.requests (endpoint text, payload jsonb);
    CREATE SEQUENCE net.test_request_id;
    CREATE FUNCTION net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer)
      RETURNS bigint LANGUAGE plpgsql AS $$
      BEGIN
        IF (body->>'owner') = current_setting('p0.reject_owner',true) THEN
          RAISE EXCEPTION 'network error with sensitive headers';
        END IF;
        INSERT INTO net.requests VALUES (url, body);
        RETURN nextval('net.test_request_id');
      END
      $$;
  `)

  await client.query(
    await readFile(
      new URL('./maintenance-fixture.sql', import.meta.url),
      'utf8',
    ),
  )

  for (const name of [
    '20260728000001_add_company_archived',
    '20260728000002_add_company_next_action',
    '20260728000003_add_company_activities_contacts',
    '20260807000001_add_ai_credits',
    '20260813000002_add_resume_comments',
    '20260814000001_add_version_centric_resume_comments',
    '20260816073703_add_ai_credit_reservations',
    '20260816074307_add_backend_operation_metrics',
    '20260816170453_add_backend_maintenance_jobs',
    '20261014131437_tracker_workflow_stages',
    '20261018095226_enable_independent_github_stars_refresh',
    '20261022123805_official_resume_template_resources',
    '20261025093029_resume_import_cache_and_limits',
    '20261026103110_job_submissions_profile',
    '20261028063058_tracker_company_processes',
    '20261028075751_tracker_focus',
    '20261126090600_tracker_pages',
    '20261218140100_tracker_board_rank',
    '20261218140200_tracker_confirmed_moves',
    '20261222080000_tracker_company_logo',
    '20261223041000_tracker_material_corrections',
    '20261223051000_tracker_workflow_integrity',
    '20261223075000_confirmed_tracker_deletion',
    '20261223075100_confirmed_tracker_fields',
    '20261223075200_submission_detail_corrections',
    '20261223090000_submission_source_revision',
    '20261229112000_submission_material',
    '20261229115900_tracker_event_labels',
    '20261229120000_submission_cleanup',
    '20261230050000_tracker',
    '20261230110000_tracker_deletion',
  ]) {
    const file = new URL(
      `../../supabase/migrations/${name}.sql`,
      import.meta.url,
    )

    let migration = await readFile(file, 'utf8')

    if (name === '20260816170453_add_backend_maintenance_jobs')
      migration = migration.replace(/^CREATE EXTENSION .*;$/gm, '')

    if (name === '20261229112000_submission_material') {
      await client.query(
        await readFile(
          new URL('./submission-upgrade.sql', import.meta.url),
          'utf8',
        ),
      )
    }

    await client.query(migration.replace(/^begin;([\s\S]*)commit;\s*$/i, '$1'))
  }

  await client.query(`do $test$
    declare
      old submission_upgrade%rowtype;
      repeated jsonb;
    begin
      select * into strict old from submission_upgrade;
      assert to_regclass('public.job_submission_correction_receipts') is null;
      assert not has_table_privilege('service_role','private.retired_submission_corrections','select,insert,update,delete');
      assert exists (select 1 from private.retired_submission_corrections where operation_id=old.operation_id);
      set local role service_role;
      repeated := public.save_job_submission_material(
        old.owner_id,old.submission_id,old.job_id,old.input,old.material,true,true,'核对原件'
      );
      assert repeated is not null and not (repeated ? 'correctionOperationId');
      reset role;
      assert (select count(*) from private.retired_submission_corrections)=1;
    end
  $test$;`)
}

export async function checkSubmissionSource(
  client: Client,
  upgradeMaintenance: () => Promise<void>,
) {
  const account = randomUUID()
  const other = randomUUID()
  const resume = randomUUID()
  const company = randomUUID()
  const job = randomUUID()
  const secondJob = randomUUID()
  const submission = randomUUID()
  const original = '2026-12-22T10:10:10.123456Z'
  const material = { kind: 'platform', resumeId: resume, versionId: null }

  const input = {
    submittedOn: '2026-12-22',
    channel: '官网',
    note: null,
    expectedWorkflowRevision: 0,
    sourceUpdatedAt: original,
  }

  await client.query('BEGIN')

  try {
    await installSubmissionWorkflow(client)
    await upgradeMaintenance()

    await client.query('INSERT INTO auth.users (id) VALUES ($1), ($2)', [
      account,
      other,
    ])

    await client.query(
      `INSERT INTO public.resume_config (user_id,resume_id,updated_at,basics,template_binding)
       VALUES ($1,$2,$3,'{"name":"原稿"}','{"source":"official","templateId":"default","templateVersion":1}')`,
      [account, resume, original],
    )

    await client.query(
      "INSERT INTO public.tracker_companies (id,user_id,name) VALUES ($1,$2,'青山')",
      [company, account],
    )

    await client.query(
      `INSERT INTO public.company (id,user_id,tracker_company_id,company,position,location)
       VALUES ($1,$3,$4,'青山','前端','上海'), ($2,$3,$4,'青山','设计','上海')`,
      [job, secondJob, account, company],
    )

    await client.query(`savepoint focus_change`)

    const {
      rows: [before],
    } = await client.query(
      'select coalesce(updated_at,created_at)::text as revision, workflow_revision from public.company where id=$1',
      [job],
    )

    await client.query(
      'update public.company set focused_at=now() where id=$1',
      [job],
    )

    await client.query("select set_config('request.jwt.claim.sub',$1,true)", [
      account,
    ])

    await client.query('set local role authenticated')

    const deleted = await client.query(
      "select public.delete_confirmed_tracker_job($1,'青山','前端',$3,$2,null,null) as result",
      [job, before.workflow_revision, before.revision],
    )

    assert.equal(deleted.rows[0].result.id, job)
    await client.query('rollback to savepoint focus_change')

    await client.query('SET LOCAL ROLE service_role')

    async function submit(
      id = submission,
      target = job,
      changes: Partial<typeof input> = {},
    ) {
      const { rows } = await client.query(
        "SELECT public.save_job_submission_material($1,$2,$3,$4,$5,false,false,'') AS receipt",
        [account, id, target, { ...input, ...changes }, material],
      )

      return rows[0].receipt
    }

    async function conflict(
      attempt: () => Promise<unknown>,
      message: string,
      detail?: string,
    ) {
      await client.query('SAVEPOINT attempt')

      await assert.rejects(attempt(), {
        code: '23505',
        message,
        ...(detail ? { detail } : {}),
      })

      await client.query('ROLLBACK TO SAVEPOINT attempt')
      await client.query('RELEASE SAVEPOINT attempt')
    }

    await conflict(
      () => submit(submission, job, { sourceUpdatedAt: undefined }),
      'material_source_changed',
    )

    await conflict(
      () =>
        submit(submission, job, {
          sourceUpdatedAt: '2026-12-22T10:10:10.123455Z',
        }),
      'material_source_changed',
    )

    // 即使直接插入，其他账号也不能用相同的时间戳登记这份简历。
    await conflict(
      () =>
        client.query(
          `INSERT INTO public.job_submissions (
           id,user_id,job_id,resume_id,material_kind,projection_reference_date,
           snapshot,template_manifest,request_payload
         ) VALUES ($1,$2,$3,$4,'platform',current_date,'{}','{}',$5)`,
          [submission, other, job, resume, { input, material }],
        ),
      'material_source_changed',
    )

    const receipt = await submit()

    assert.equal(receipt.id, submission)
    assert.equal(receipt.job_id, job)
    assert.equal(receipt.is_primary, true)
    assert.equal(receipt.material_kind, 'platform')
    assert.equal('snapshot' in receipt, false)
    assert.equal('request_payload' in receipt, false)
    assert.deepEqual(await submit(), receipt)

    const edited = await client.query(
      `UPDATE public.resume_config SET basics = '{"name":"新稿"}' WHERE resume_id = $1
       RETURNING to_jsonb(updated_at) AS revision, updated_at <> $2::timestamptz AS changed`,
      [resume, original],
    )

    assert.equal(edited.rows[0].changed, true)

    const revision = edited.rows[0].revision

    // 首次提交已推进岗位、正文也已更新。重发原请求必须先认回执，不重新截取当前稿。
    assert.deepEqual(await submit(), receipt)

    await conflict(
      () => submit(submission, job, { sourceUpdatedAt: revision }),
      'request_conflict',
    )

    await conflict(
      () => submit(randomUUID()),
      'submission_already_recorded',
      submission,
    )

    await conflict(
      () => submit(randomUUID(), secondJob),
      'material_source_changed',
    )

    const saved = await client.query(
      `SELECT s.id, s.request_payload #>> '{input,sourceUpdatedAt}' AS revision,
              s.snapshot #>> '{basics,name}' AS name, c.status,
              c.workflow_revision::int AS workflow, jsonb_array_length(c.activities) AS events,
              c.activities #>> '{-1,from_stage}' AS source, c.activities #>> '{-1,to_stage}' AS target,
              c.activities #>> '{-1,label}' AS label
       FROM public.job_submissions s JOIN public.company c ON c.id = s.job_id
       WHERE s.user_id = $1`,
      [account],
    )

    assert.deepEqual(saved.rows, [
      {
        id: submission,
        revision: original,
        name: '原稿',
        status: 'applied',
        workflow: 1,
        events: 1,
        source: 'saved',
        target: 'applied',
        label: '',
      },
    ])

    await client.query('SAVEPOINT rules')
    await client.query('RESET ROLE')

    await client.query(
      "UPDATE public.tracker_companies SET process_policy='single_active' WHERE id=$1",
      [company],
    )

    await assert.rejects(
      client.query("UPDATE public.company SET status='interview' WHERE id=$1", [
        secondJob,
      ]),
      { message: 'active_process_conflict', detail: job },
    )

    await client.query('ROLLBACK TO SAVEPOINT rules')

    await client.query('SAVEPOINT reassign')
    await client.query('RESET ROLE')

    const destination = randomUUID()

    await client.query(
      "insert into public.tracker_companies(id,user_id,name) values ($1,$2,'新公司')",
      [destination, account],
    )

    await client.query("select set_config('request.jwt.claim.sub',$1,true)", [
      account,
    ])

    await client.query('SET LOCAL ROLE authenticated')

    const moved = await client.query(
      'select workflow_revision::int as rev from public.write_tracker_fields($1,$2,$3)',
      [
        job,
        { tracker_company_id: company },
        { tracker_company_id: destination },
      ],
    )

    assert.equal(moved.rows[0].rev, 1, '更换公司不改变流程修订')
    await client.query('ROLLBACK TO SAVEPOINT reassign')

    await client.query('SAVEPOINT reopen')
    await client.query('RESET ROLE')

    await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [
      account,
    ])

    await client.query('SET LOCAL ROLE authenticated')

    await client.query(
      `SELECT public.write_tracker_workflow($1,1,jsonb_build_object(
        'status','rejected',
        'stage_details',c.stage_details || '[{"stage":"rejected","status":"已拒绝","notes":"","source_stage":"applied"}]'::jsonb,
        'interview_sub_stages','[]'::jsonb,
        'activities',c.activities || jsonb_build_array(jsonb_build_object(
          'id',gen_random_uuid(),'type','status_change','from_stage','applied','to_stage','rejected','label','旧的结束文字'
        ))
      )) FROM public.company c WHERE id=$1`,
      [job],
    )

    const updateNote = (revision: number) =>
      client.query(
        `SELECT workflow_revision::int AS rev FROM public.write_tracker_workflow($1,$2,'{"next_action":"跟进"}')`,
        [job, revision],
      )

    await client.query('SAVEPOINT edits')
    assert.equal((await updateNote(2)).rows[0].rev, 3)

    await assert.rejects(updateNote(2), {
      message: 'workflow_revision_conflict',
    })

    await client.query('ROLLBACK TO SAVEPOINT edits')

    await client.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [
      other,
    ])

    await assert.rejects(updateNote(2), { message: 'job_not_found' })
    await client.query('ROLLBACK TO SAVEPOINT edits')

    const event = randomUUID()

    const reopen = (revision = 2) =>
      client.query(
        "SELECT activities,interview_sub_stages,workflow_revision::int AS revision FROM public.reopen_tracker_process($1,$2,'interview',current_date,'补面',$3,false)",
        [job, event, revision],
      )

    await client.query('savepoint legacy_rejection')
    await client.query('RESET ROLE')

    const legacy = await client.query(
      `update public.company set stage_details='[{"stage":"interview","status":"已拒绝"}]' where id=$1 returning workflow_revision::int as rev`,
      [job],
    )

    await client.query('SET LOCAL ROLE authenticated')

    assert.equal(
      (await reopen(legacy.rows[0].rev)).rows[0].activities.at(-1)
        .resume_details.source_stage,
      'interview',
    )

    await client.query('rollback to savepoint legacy_rejection')

    for (const empty of [null, 'null']) {
      await client.query('SAVEPOINT legacy_rounds')
      await client.query('RESET ROLE')

      const edited = await client.query(
        'update public.company set interview_sub_stages=$1::jsonb where id=$2 returning workflow_revision::int as revision',
        [empty, job],
      )

      await client.query('SET LOCAL ROLE authenticated')

      const restored = (await reopen(edited.rows[0].revision)).rows[0]

      assert.deepEqual(
        restored.activities.at(-1).resume_details.history_round_ids,
        [],
      )

      assert.equal(restored.interview_sub_stages[0].label, '')
      await client.query('ROLLBACK TO SAVEPOINT legacy_rounds')
    }

    const {
      rows: [resumed],
    } = await reopen()

    assert.equal(resumed.revision, 3)
    assert.equal(resumed.activities.at(-2).label, '旧的结束文字')
    assert.equal(resumed.activities.at(-1).label, '')
    assert.equal(resumed.activities.at(-1).note, '补面')

    assert.equal(
      resumed.activities.at(-1).resume_details.source_stage,
      'applied',
    )

    assert.equal(resumed.interview_sub_stages.at(-1).origin, 'workflow_resume')
    assert.deepEqual((await reopen()).rows[0], resumed)
    await client.query('ROLLBACK TO SAVEPOINT reopen')

    const correct = () =>
      client.query(
        "SELECT public.save_job_submission_material($1,$2,$3,$4,$5,true,true,'') AS receipt",
        [
          account,
          submission,
          job,
          { expectedSupplementedAt: null, sourceUpdatedAt: revision },
          material,
        ],
      )

    const changed = (await correct()).rows[0].receipt

    assert.ok(changed.supplemented_at)
    assert.deepEqual((await correct()).rows[0].receipt, changed)

    assert.deepEqual(
      (
        await client.query(
          'select reason from public.job_submission_revisions where submission_id=$1',
          [submission],
        )
      ).rows,
      [{ reason: null }],
    )

    const newRevision = (
      await client.query(
        `UPDATE public.resume_config SET basics = '{"name":"后续编辑"}' WHERE resume_id = $1
       RETURNING to_jsonb(updated_at) AS revision`,
        [resume],
      )
    ).rows[0].revision

    await conflict(
      () =>
        client.query(
          "SELECT public.save_job_submission_material($1,$2,$3,$4,$5,true,true,'')",
          [
            account,
            submission,
            job,
            { expectedSupplementedAt: null, sourceUpdatedAt: newRevision },
            material,
          ],
        ),
      'material_correction_stale',
    )

    const expected = {
      submittedOn: input.submittedOn,
      channel: input.channel,
      note: input.note,
    }

    const details = (patch: Record<string, unknown>) =>
      client.query(
        "SELECT public.update_job_submission_details($1,$2,$3,'') AS saved",
        [account, submission, { expected, ...expected, ...patch }],
      )

    await details({ channel: '面试官' })

    const updated = (await details({ note: '已确认' })).rows[0].saved

    assert.equal(updated.channel, '面试官')
    assert.equal(updated.note, '已确认')

    await client.query('savepoint old_stages')

    await client.query(
      "update public.company set stage_details='[]' where id=$1",
      [job],
    )

    await details({ submittedOn: '2026-12-24' })

    const readDate = async () =>
      (
        await client.query(
          `select d->>'start_date' as date from public.company, lateral jsonb_array_elements(stage_details) d
        where id=$1 and d->>'stage'='applied'`,
          [job],
        )
      ).rows

    assert.deepEqual(await readDate(), [{ date: '2026-12-24' }])
    await client.query('rollback to savepoint old_stages')

    const dated = await details({ submittedOn: '2026-12-23' })

    assert.equal(dated.rows[0].saved.submitted_on, '2026-12-23')
    assert.deepEqual(await readDate(), [{ date: '2026-12-23' }])
    await client.query('savepoint stale_note')
    await assert.rejects(details({ note: '过期编辑' }), { code: 'PS409' })
    await client.query('rollback to savepoint stale_note')

    assert.equal(
      (
        await client.query(
          'select count(*)::int as n from public.job_submission_revisions',
        )
      ).rows[0].n,
      1,
    )

    const uploaded = randomUUID()
    const live = account + '/' + uploaded + '/a.pdf'

    const exempt = await client.query(
      `INSERT INTO public.job_submissions (
         id,user_id,job_id,resume_id,version_id,material_kind,request_payload,
         projection_reference_date,snapshot,template_manifest,
         file_path,file_name,file_mime,file_size,file_hash
       ) VALUES
         (gen_random_uuid(),$1,$2,$3,3,'platform','{}',current_date,'{}','{}',NULL,NULL,NULL,NULL,NULL),
         (gen_random_uuid(),$1,$2,NULL,NULL,'pending','{}',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),
         ($4,$1,$2,NULL,NULL,'file','{}',NULL,NULL,NULL,$5,'a.pdf','application/pdf',1,repeat('a',64))`,
      [account, secondJob, resume, uploaded, live],
    )

    assert.equal(exempt.rowCount, 3)
    await checkSubmissionCleanup(client, account, uploaded, live)
  } finally {
    await client.query('ROLLBACK')
  }
}

async function checkSubmissionCleanup(
  client: Client,
  owner: string,
  id: string,
  live: string,
) {
  const orphan = owner + '/' + id + '/old.docx'

  await client.query('RESET ROLE')

  await client.query(
    'INSERT INTO private.deleted_submission_files(owner_id, submission_id, file_path) VALUES ($1,$2,$3),($1,$2,$4)',
    [owner, id, live, orphan],
  )

  await client.query(
    "INSERT INTO storage.objects VALUES ('job-submission-materials',$1),('job-submission-materials',$2)",
    [live, orphan],
  )

  const dispatch = async () =>
    (await client.query('SELECT private.dispatch_submission_cleanup() AS n'))
      .rows[0].n

  assert.equal(await dispatch(), 0)

  await client.query(`INSERT INTO vault.decrypted_secrets VALUES
    ('resume_backend_project_url','https://local-fixture.supabase.co'),
    ('resume_backend_maintenance_token',repeat('a',40))`)

  assert.equal(await dispatch(), 1)

  assert.deepEqual((await client.query('SELECT * FROM net.requests')).rows, [
    {
      endpoint:
        'https://local-fixture.supabase.co/functions/v1/job-submissions/cleanup',
      payload: { owner },
    },
  ])

  const otherOwner = randomUUID()

  const project = (url: string) =>
    client.query(
      "UPDATE vault.decrypted_secrets SET decrypted_secret=$1 WHERE name='resume_backend_project_url'",
      [url],
    )

  for (const invalid of [
    'http://example.org',
    'https://host:secret@example.org',
    'https://example.org/path',
    'https://example.org?ref=other',
    'https://example.org:99999',
  ]) {
    await project(invalid)
    assert.equal(await dispatch(), 0)
  }

  await project('https://api.resume.example:9443/')
  await client.query("select set_config('p0.reject_owner',$1,true)", [owner])

  await client.query(
    'insert into private.deleted_submission_files(owner_id,submission_id,file_path) values($1,$2,$3)',
    [otherOwner, id, otherOwner + '/' + id + '/orphan.docx'],
  )

  assert.equal(await dispatch(), 1, '一个账号失败不能回滚另一账号的自托管清理')

  const sent = await client.query('select * from net.requests')

  assert.deepEqual(sent.rows[1], {
    endpoint:
      'https://api.resume.example:9443/functions/v1/job-submissions/cleanup',
    payload: { owner: otherOwner },
  })

  assert.equal(sent.rowCount, 2)

  await client.query(
    'delete from private.deleted_submission_files where owner_id=$1',
    [otherOwner],
  )

  await client.query('SET LOCAL ROLE authenticated')

  for (const routine of [
    'private.dispatch_submission_cleanup()',
    'public.pending_deleted_submission_files(null)',
  ]) {
    await client.query('SAVEPOINT denied')
    await assert.rejects(client.query('SELECT ' + routine), { code: '42501' })
    await client.query('ROLLBACK TO SAVEPOINT denied')
  }

  const queue = async () =>
    (
      await client.query(
        'SELECT public.pending_deleted_submission_files($1) AS paths',
        [owner],
      )
    ).rows[0].paths

  await client.query('SET LOCAL ROLE service_role')
  assert.deepEqual(await queue(), [orphan])
  await client.query('RESET ROLE')
  await client.query('DELETE FROM storage.objects WHERE name=$1', [orphan])
  await client.query('SET LOCAL ROLE service_role')
  assert.deepEqual(await queue(), [])
  await client.query('RESET ROLE')

  assert.deepEqual(
    (
      await client.query(
        'SELECT file_path FROM private.deleted_submission_files',
      )
    ).rows,
    [{ file_path: live }],
  )
}
