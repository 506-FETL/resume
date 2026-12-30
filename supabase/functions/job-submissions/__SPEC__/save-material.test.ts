import { strict as assert } from 'node:assert'
import { PDFDocument } from 'npm:pdf-lib@1.17.1'
import { saveSubmissionMaterial, UNCONFIRMED } from '../save-material.ts'

const id = crypto.randomUUID()
const userId = crypto.randomUUID()
const jobId = 'b7a792bd-a8c9-49fc-b625-98dc64991e3e'
const beforeId = 'e3a822fd-c520-4b02-9709-b73a9bb50c58'
const sourceUpdatedAt = '2026-12-23T09:10:11.123456+00:00'

const placement = {
  source: 'saved',
  expectedRank: '5000000000001234.0000000000001',
  expectedUpdatedAt: sourceUpdatedAt,
  expectedWorkflowRevision: 7,
  beforeId,
  afterId: null,
}

const record = {
  materialKind: 'pending',
  jobId,
  expected_workflow_revision: 7,
  boardPlacement: placement,
}

const receipt = { id, job_id: jobId, user_id: userId }

function prepare(
  result: { data?: unknown; error?: unknown } = { data: receipt },
) {
  const queries: string[] = []
  const writes: { name: string; args: Record<string, unknown> }[] = []
  const uploads: string[] = []
  const removed: string[] = []
  const form = new FormData()

  const admin = {
    from(table: string) {
      queries.push(table)

      const filters: Record<string, string> = {}

      return {
        select() {
          return this
        },
        eq(key: string, value: string) {
          filters[key] = value

          return this
        },
        maybeSingle() {
          if (table === 'company') {
            assert.deepEqual(filters, { id: jobId, user_id: userId })

            return { data: { id: jobId } }
          }

          assert.equal(table, 'job_submissions')
          assert.deepEqual(filters, { id, job_id: jobId, user_id: userId })

          return { data: { material_kind: 'file' } }
        },
        limit() {
          assert.equal(filters.user_id, userId)

          assert.equal(
            filters.file_path ?? filters['before_snapshot->>file_path'],
            uploads[0],
          )

          return { data: [] }
        },
      }
    },
    rpc(name: string, args: Record<string, unknown>) {
      writes.push({ name, args })

      return result
    },
    storage: {
      from: () => ({
        upload(path: string) {
          uploads.push(path)

          return { error: null }
        },
        remove(paths: string[]) {
          removed.push(...paths)

          return { error: null }
        },
      }),
    },
  }

  type Admin = Parameters<typeof saveSubmissionMaterial>[0]['admin']

  return {
    queries,
    writes,
    form,
    uploads,
    removed,
    save: (
      input: Record<string, unknown>,
      action: 'record' | 'correct-material' = 'record',
    ) =>
      saveSubmissionMaterial({
        admin: admin as unknown as Admin,
        userId,
        id,
        action,
        input,
        form,
        respond: (body, status = 200) => Response.json(body, { status }),
      }),
  }
}

Deno.test(
  '从已保存拖到已投递时，落点与流程修订由同一次投递事务核对',
  async () => {
    const edge = prepare()
    const response = await edge.save(record)

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), receipt)
    assert.deepEqual(edge.queries, ['company'])

    assert.deepEqual(edge.writes, [
      {
        name: 'save_board_job_submission',
        args: {
          p_user_id: userId,
          p_id: id,
          p_job_id: jobId,
          p_input: {
            expectedWorkflowRevision: 7,
            submittedOn: null,
            channel: null,
            note: null,
          },
          p_material: { kind: 'pending' },
          p_placement: placement,
        },
      },
    ])
  },
)

Deno.test('拒绝错误的阶段、落点和版本，不读取岗位或提交投递', async () => {
  const edge = prepare()

  for (const change of [
    { source: 'interview' },
    { expectedRank: '0' },
    { expectedUpdatedAt: 'unknown' },
    { expectedWorkflowRevision: 8 },
    { beforeId: jobId.toUpperCase() },
    { afterId: beforeId.toUpperCase() },
    { afterId: 'invalid' },
  ]) {
    const response = await edge.save({
      ...record,
      boardPlacement: { ...placement, ...change },
    })

    assert.equal(response.status, 400)
  }

  for (const revision of [undefined, '7', -1, 0.5]) {
    const response = await edge.save({
      ...record,
      expected_workflow_revision: revision,
    })

    assert.equal(response.status, 409)
    assert.equal((await response.json()).code, 'workflow_revision_conflict')
  }

  assert.deepEqual(edge.queries, [])
  assert.deepEqual(edge.writes, [])
})

Deno.test(
  '普通投递保留简历版本，原件更正独立核对操作编号和原修订',
  async () => {
    const edge = prepare()
    const operationId = crypto.randomUUID()

    const source = {
      jobId,
      materialKind: 'platform',
      resumeId: crypto.randomUUID(),
      sourceUpdatedAt,
    }

    await edge.save({
      ...source,
      expected_workflow_revision: 0,
      submittedOn: '2026-12-23',
    })

    await edge.save(
      {
        ...source,
        reason: '  更换原件  ',
        expectedSupplementedAt: null,
        operationId,
      },
      'correct-material',
    )

    assert.deepEqual(
      edge.writes.map(({ name }) => name),
      ['save_job_submission_material', 'save_job_submission_material'],
    )

    const [first, correction] = edge.writes.map(({ args }) => args)

    assert.deepEqual(first.p_input, {
      expectedWorkflowRevision: 0,
      sourceUpdatedAt,
      submittedOn: '2026-12-23',
      channel: null,
      note: null,
    })

    assert.deepEqual(correction.p_input, {
      operationId,
      expectedSupplementedAt: null,
      sourceUpdatedAt,
    })

    assert.equal('p_placement' in first, false)
    assert.equal('p_placement' in correction, false)
    assert.equal(first.p_supplement, false)
    assert.equal(correction.p_supplement, true)
    assert.equal(correction.p_replace, true)
    assert.equal(correction.p_reason, '更换原件')
    assert.deepEqual(edge.queries, ['company', 'company', 'job_submissions'])
  },
)

Deno.test(
  '回执不匹配或请求超时时保留原件，数据库明确拒绝后才回查引用并清理',
  async () => {
    const pdf = await PDFDocument.create()

    pdf.addPage()

    const bytes = await pdf.save({ useObjectStreams: false })

    const file = new File([new Uint8Array(bytes)], '简历.pdf', {
      type: 'application/pdf',
    })

    const input = { ...record, materialKind: 'file' }

    for (const result of [
      { data: { ...receipt, id: crypto.randomUUID() } },
      { data: { ...receipt, user_id: crypto.randomUUID() } },
      { data: { ...receipt, job_id: crypto.randomUUID() } },
      { error: { code: '57014' } },
    ]) {
      const edge = prepare(result)

      edge.form.set('file', file)

      const response = await edge.save(input)

      assert.equal(response.status, 503)
      assert.equal((await response.json()).error, UNCONFIRMED)
      assert.equal(edge.uploads.length, 1)
      assert.deepEqual(edge.queries, ['company'])
      assert.deepEqual(edge.removed, [])
    }

    const error = { code: '40001', message: 'tracker_board_conflict' }
    const rejected = prepare({ error })

    rejected.form.set('file', file)
    await assert.rejects(rejected.save(input), error)

    assert.deepEqual(rejected.queries, [
      'company',
      'job_submissions',
      'job_submission_revisions',
    ])

    assert.deepEqual(rejected.removed, rejected.uploads)
  },
)
