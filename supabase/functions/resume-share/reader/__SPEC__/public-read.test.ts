import { sha256Hex } from '../../../shared/resume-comment-core.ts'
import { strict as assert } from 'node:assert'
import { readPublicShare } from '../public-read.ts'
import { readShareRequest } from '../../transport/input.ts'

const version = {
  id: 1,
  user_id: 'owner',
  resume_id: 'resume',
  status: 'frozen',
  document_revision: 1,
  projection_reference_date: '2026-12-01',
}

const policy = {
  id: 'link',
  version_id: 1,
  current_release_id: 'release',
  source_kind: 'history',
  is_active: true,
  password_hash: null,
  allow_comments: false,
  show_phone: true,
  show_email: true,
}

async function read(changes: Record<string, unknown>, live = false) {
  const template = { templateId: 'fixture', templateVersion: 1 }

  const content = JSON.stringify({
    schemaVersion: 3,
    renderContract: 'declarative-page@1',
    templateId: template.templateId,
    version: 1,
    assets: [],
  })

  const source_kind = live ? 'current' : 'history'
  const storedPolicy = { ...policy, source_kind, ...changes }
  const queries = new Map<string, string>()
  const calls: string[] = []

  const rows: Record<string, unknown> = {
    resume_config: {
      basics: { phone: '12345678901', name: '林' },
      template_binding: template,
      share: [storedPolicy],
      version: { ...version, status: 'active' },
      current_version_id: 1,
      display_name: '简历',
    },
    official_resume_template_versions: {
      content,
      content_hash: sha256Hex(content),
    },
    resume_comment_threads: [],
    resume_shares: {
      ...policy,
      source_kind,
      user_id: 'owner',
      resume_id: 'resume',
      version,
      current_release: { id: 'release', release_no: 1 },
    },
    resume_share_releases: {
      snapshot: { basics: { phone: '12345678901', name: '林' } },
      template_manifest: {},
      share: [storedPolicy],
    },
    resume_comment_scopes: {
      id: 'scope',
      projection_reference_date: version.projection_reference_date,
      document_revision: 1,
    },
  }

  const admin = {
    rpc(name: string) {
      calls.push(name)

      return { data: null, error: { code: 'P0409' } }
    },
    from(table: string) {
      calls.push(table)

      const result = () => ({ data: rows[table], error: null })

      const query = {
        select: (columns: string) => {
          queries.set(table, columns)

          return query
        },
        eq: (column: string, value: string) => {
          if (column === 'share.id') assert.equal(value, 'link')

          return query
        },
        not: () => query,
        is: () => query,
        maybeSingle: result,
        single: result,
      }

      return query
    },
  }

  const req = new Request('https://example.invalid/?token=abc', {
    method: 'POST',
    body: JSON.stringify({ refresh: true }),
  })

  type Input = Parameters<typeof readPublicShare>[0]

  const response = await readPublicShare({
    req,
    admin: admin as unknown as Input['admin'],
    context: {} as Input['context'],
    commentTokenSecret: 'fixture-only'.repeat(3),
    input: await readShareRequest(req),
    unavailable: () => new Response(null, { status: 404 }),
    json: (body, status) => Response.json(body, { status }),
  })

  assert.match(
    queries.get(live ? 'resume_config' : 'resume_share_releases')!,
    /share:resume_shares!.*!inner\(.*show_phone/,
  )

  return { response, calls }
}

Deno.test(
  '固定分享读取与正文同一次查询的联系方式设置，无末尾权限查询',
  async () => {
    const { response, calls } = await read({ show_phone: false })

    assert.equal(response.status, 200)

    assert.deepEqual(calls, [
      'resume_shares',
      'resume_share_releases',
      'resume_comment_scopes',
    ])

    const result = await response.json()

    assert.equal(result.snapshot.basics.name, '林')
    assert(!JSON.stringify(result).includes('12345678901'))
    assert(!result.comment_access_token)
  },
)

Deno.test('分享在读取正文时已关闭、改密或换版时不会返回正文', async () => {
  const closed = await read({ is_active: false })

  assert.equal(closed.response.status, 404)

  const password = await read({ password_hash: 'new' })

  assert.deepEqual(await password.response.json(), { needPassword: true })

  const changed = await read({ version_id: 2 })

  assert.equal(changed.response.status, 503)
})

Deno.test(
  '实时展示链接不公开评论时不查评论范围，不生成锚点或暴露关联字段',
  async () => {
    const { response, calls } = await read(
      { show_phone: false, purpose: 'showcase' },
      true,
    )

    assert.equal(response.status, 200)

    const result = await response.json()

    assert.equal(result.snapshot.basics.name, '林')
    assert(!JSON.stringify(result).includes('12345678901'))
    assert(!('share' in result.snapshot))
    assert(!result.comment_scope_id)

    assert.equal(
      result.projection_reference_date,
      version.projection_reference_date,
    )

    assert.deepEqual(calls, [
      'resume_shares',
      'resume_config',
      'official_resume_template_versions',
    ])
  },
)

Deno.test('实时评论投影发生版本冲突只提交一次，不轮询旧正文', async () => {
  const { response, calls } = await read({ allow_comments: true }, true)

  assert.equal(response.status, 503)

  assert.equal(
    calls.filter((name) => name === 'sync_live_resume_share_document').length,
    1,
  )

  assert.equal(calls.filter((name) => name === 'resume_config').length, 1)
})
