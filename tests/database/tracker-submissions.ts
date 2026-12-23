import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { Client } from 'pg'

async function installSubmissionWorkflow(client: Client) {
  // 隔离库不安装存储服务，仅提供迁移声明存储策略所需的表。岗位、投递、模板和触发器均用真实迁移。
  await client.query(`
    GRANT USAGE ON SCHEMA private TO authenticated;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (
      id text PRIMARY KEY, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]
    );
    CREATE TABLE storage.objects (bucket_id text, name text);
  `)

  for (const name of [
    '20260728000001_add_company_archived',
    '20260728000002_add_company_next_action',
    '20260728000003_add_company_activities_contacts',
    '20261014131437_tracker_workflow_stages',
    '20261022123805_official_resume_template_resources',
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
    '20261223090000_submission_source_revision',
  ]) {
    const file = new URL(
      `../../supabase/migrations/${name}.sql`,
      import.meta.url,
    )

    const migration = await readFile(file, 'utf8')

    await client.query(migration.replace(/^begin;([\s\S]*)commit;\s*$/i, '$1'))
  }
}

export async function checkSubmissionSource(client: Client) {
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
              c.workflow_revision::int AS workflow, jsonb_array_length(c.activities) AS events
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
      },
    ])

    const exempt = await client.query(
      `INSERT INTO public.job_submissions (
         id,user_id,job_id,resume_id,version_id,material_kind,request_payload,
         projection_reference_date,snapshot,template_manifest,
         file_path,file_name,file_mime,file_size,file_hash
       ) VALUES
         (gen_random_uuid(),$1,$2,$3,3,'platform','{}',current_date,'{}','{}',NULL,NULL,NULL,NULL,NULL),
         (gen_random_uuid(),$1,$2,NULL,NULL,'pending','{}',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL),
         (gen_random_uuid(),$1,$2,NULL,NULL,'file','{}',NULL,NULL,NULL,'draft','a.pdf','application/pdf',1,repeat('a',64))`,
      [account, secondJob, resume],
    )

    assert.equal(exempt.rowCount, 3)
  } finally {
    await client.query('ROLLBACK')
  }
}
