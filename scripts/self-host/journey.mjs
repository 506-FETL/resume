import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID, randomBytes } from 'node:crypto'
import { chromium } from '@playwright/test'
import { exercisePeers } from '../../tests/browser/fixtures/peers/actions.ts'
import { Client } from 'pg'
import { createServer } from 'vite'
import * as Automerge from '@automerge/automerge'
import {
  checkSnapshot,
  owner,
  read,
  save,
} from '../../tests/database/fixture.ts'
import { releases, hashBytes } from './releases.ts'

const status = JSON.parse(
  execFileSync('supabase', ['status', '-o', 'json'], {
    cwd: '.cache/self-host',
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }),
)

assert.ok(['localhost', '127.0.0.1'].includes(new URL(status.DB_URL).hostname))

const server = await createServer({
  server: {
    host: '127.0.0.1',
    port: 4293,
    strictPort: true,
    hmr: false,
    watch: null,
    open: false,
  },
})

const load = (name) => server.ssrLoadModule('/src/modules/' + name + '.ts')
const client = new Client({ connectionString: status.DB_URL })
const query = (sql, values) => client.query(sql, values)
const resumeId = randomUUID()
const target = randomUUID()
const { templateId, version: templateVersion } = releases[0].definition
const binding = { source: 'official', templateId, templateVersion }

async function insert(id, data, parent = null) {
  await query(
    `insert into public.resume_config
 (user_id,resume_id,display_name,template_binding,basics,work_experience,job_intent,parent_resume_id,derived_status)
 values($1,$2,'验收',$3,$4,$5,$6,$7,$8)`,
    [
      owner,
      id,
      binding,
      data.basics,
      data.work_experience,
      data.job_intent,
      parent,
      parent ? 'ready' : null,
    ],
  )
}

async function run() {
  const { parseResumeText } = await load('import/domain/parse/parse-text')
  const { resumeSchema } = await load('resume/contracts/schema/form/index')

  const { normalizeResumeFormData, normalizeResumeSection } = await load(
    'resume/contracts/schema/normalize',
  )

  const { parseAssistantSection } = await load(
    'resume/contracts/schema/assistant-section',
  )

  const { planRemoteFormSync } = await load(
    'resume/application/document/form-remote-sync',
  )

  const { buildWriteOps } = await load('resume/application/document/write-plan')

  const { classifyLeaf } = await load(
    'resume/application/document/classify-leaf',
  )

  const { applyWriteOpsDefault } = await load(
    'resume/adapters/automerge/document/operations/apply-write-ops',
  )

  const { content } = parseResumeText(
    '林晓\nlin@example.org\n【工作经历】\n2019年9月—2021年10月\n青山公司 前端工程师\n负责产品开发\n2021.11 至今\n海风研究院 | 工程师\n维护工具链',
  )

  const imported = resumeSchema.parse(normalizeResumeFormData(content))
  const key = 'work_experience'
  const section = (doc) => normalizeResumeSection(key, doc[key])

  function edit(doc, items) {
    const plan = planRemoteFormSync(section(doc), { items }, ['items'], [], key)
    const ops = buildWriteOps(plan, key, classifyLeaf)

    return Automerge.change(Automerge.clone(doc), (draft) =>
      applyWriteOpsDefault(draft, ops),
    )
  }

  const base = Automerge.from({
    _metadata: { userId: owner, resumeId, version: 1 },
    ...imported,
  })

  const [first, second] = section(base).items

  assert.equal(first.companyName, '青山公司')
  assert.equal(second.companyName, '海风研究院')

  const browser = await chromium.launch()
  let merged

  try {
    await server.listen()

    const origin = 'http://127.0.0.1:4293'

    const peer = async () => {
      const page = await browser.newPage({ serviceWorkers: 'block' })

      await page.route('**/*', (route) =>
        new URL(route.request().url()).origin === origin
          ? route.continue()
          : route.abort(),
      )

      page.on('pageerror', (error) => console.error(error.message))

      return page
    }

    const bytes = await exercisePeers(
      await peer(),
      await peer(),
      origin,
      Array.from(Automerge.save(base)),
    )

    merged = Automerge.load(new Uint8Array(bytes))
  } finally {
    await browser.close()
  }

  const [head, tail] = section(merged).items

  assert.equal(head.entryId, second.entryId)
  assert.equal(tail.position, '前端架构师')

  // 固定模型的工具入参，避免测试依赖公网、额度和生成随机性。
  const ai = parseAssistantSection(
    key,
    { items: [{ ...head, workInfo: '<p>维护构建工具链</p>' }, tail] },
    section(merged),
  )

  assert.ok(ai.data, ai.error)

  const { planSectionChange } = await load('resume/domain/section-change')

  const { proposed } = planSectionChange(
    key,
    { expected: section(merged), next: ai.data },
    section(merged),
  )

  const result = edit(merged, proposed.items)
  const work = section(result)
  const saved = { ...imported, [key]: work }

  await query('insert into auth.users(id) values ($1)', [owner])
  await query("select set_config('request.jwt.claim.sub',$1,true)", [owner])
  await query('set local role authenticated')
  await insert(resumeId, imported)

  const before = await read(client, base)

  const request = {
    updatedAt: before.config.updated_at,
    config: { [key]: work },
  }

  await save(client, result, request)
  await query('savepoint stale')
  await assert.rejects(save(client, base, request), { code: '40001' })
  await query('rollback to savepoint stale')
  await checkSnapshot(client, result)

  const current = await read(client, result)

  assert.deepEqual(current.config[key], work)

  const date = '2026-12-24'

  const operation = randomUUID()

  const history = () =>
    query(
      "select public.save_resume_version_once($1,$2,$3,'manual',$4) as receipt",
      [
        owner,
        resumeId,
        operation,
        {
          base_updated_at: current.config.updated_at,
          snapshot: saved,
          tags: [],
          projection_reference_date: date,
          version_name: '协作稿',
          content_hash: hashBytes(JSON.stringify(saved)),
        },
      ],
    )

  const firstSave = (await history()).rows[0].receipt

  const { receipt } = (await history()).rows[0]

  assert.equal(receipt.replayed, true)
  assert.equal(receipt.version.id, firstSave.version.id)

  const variant = resumeSchema.parse({
    ...saved,
    job_intent: { ...saved.job_intent, jobIntent: '前端负责人' },
  })

  await insert(target, variant, resumeId)

  const { job } = (
    await query('select (public.create_tracker_process($1)).id as job', [
      {
        id: randomUUID(),
        company: '新城',
        position: '前端负责人',
        location: '上海',
        resume_id: target,
      },
    ])
  ).rows[0]

  const token = randomBytes(32).toString('hex')

  // 与 PostgREST 的日期字符串保持一致，避免本机零点转 UTC 后落到前一天。
  const published = await query(
    `select v.id,v.projection_reference_date::text,v.document_revision
 from public.resume_config c join public.resume_config_versions v on v.id=c.current_version_id where c.resume_id=$1`,
    [target],
  )

  const working = published.rows[0]

  assert.match(working.projection_reference_date, /^\d{4}-\d{2}-\d{2}$/)
  await query('set local role service_role')

  const release = await query(
    'select public.create_share_once($1,$2,null) as created',
    [
      owner,
      {
        p_operation_id: randomUUID(),
        p_job_id: job,
        p_resume_id: target,
        p_token: token,
        p_version_id: working.id,
        p_snapshot: variant,
        p_template_manifest: {},
        p_display_name: '岗位简历',
        p_source_kind: 'current',
        p_anchor_document: { nodes: [] },
        p_document_hash: hashBytes(JSON.stringify(variant)),
        p_projection_reference_date: working.projection_reference_date,
        p_expected_document_revision: working.document_revision,
        p_purpose: 'review',
        p_show_phone: true,
        p_show_email: true,
        p_allow_comments: true,
      },
    ],
  )

  assert.equal(release.rows[0].created.record.is_active, true)

  const submission = randomUUID()

  const input = {
    submittedOn: date,
    channel: '官网',
    note: null,
  }

  const submit = () =>
    query(
      "select public.save_job_submission_material($1,$2,$3,$4,$5,false,'') as receipt",
      [
        owner,
        submission,
        job,
        input,
        { kind: 'platform', resumeId: target, versionId: null },
      ],
    )

  assert.equal((await submit()).rows[0].receipt.id, submission)
  await query('savepoint duplicate')

  await assert.rejects(submit(), {
    code: '23505',
    message: 'submission_already_recorded',
    detail: submission,
  })

  await query('rollback to savepoint duplicate')

  // 管理连接只核对落库的内部快照，普通用户另读授权摘要。
  await query('reset role')

  const { rows } = await query(
    `select v.snapshot->'work_experience' as original,s.snapshot->'work_experience' as submitted,
 s.snapshot#>>'{job_intent,jobIntent}' as intent,c.status,c.workflow_revision::int as revision
 from public.job_submissions s join public.company c on c.id=s.job_id
 join public.resume_config r on r.resume_id=c.resume_id
 join public.resume_config_versions v on v.resume_id=r.parent_resume_id and v.id=$2
 join public.resume_shares h on h.resume_id=r.resume_id and h.token=$3 and h.is_active
 where c.id=$1`,
    [job, receipt.version.id, token],
  )

  await query('set local role authenticated')

  const visible = await query(
    'select id,resume_id from public.job_submissions where job_id=$1',
    [job],
  )

  assert.deepEqual(visible.rows, [{ id: submission, resume_id: target }])

  assert.deepEqual(rows, [
    {
      original: work,
      submitted: work,
      intent: '前端负责人',
      status: 'applied',
      revision: 1,
    },
  ])
}

try {
  await client.connect()
  await query('begin')
  await run()

  process.stdout.write(
    '导入、双副本协作、助手修改、版本、岗位发布和投递重试通过。\n',
  )
} finally {
  await query('rollback').finally(() => client.end())
  await server.close()
}
