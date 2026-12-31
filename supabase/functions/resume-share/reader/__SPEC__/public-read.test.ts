import {
  buildCommentAnchorDocument,
  sha256Hex,
} from '../../../shared/resume-comment-core.ts'
import { strict as assert } from 'node:assert'
import { readPublicShare } from '../public-read.ts'
import { readShareRequest } from '../../transport/input.ts'
import { hashPassword } from '../password.ts'
import { verifyCommentToken } from '../../../shared/review/resume-comment-auth.ts'
import { validateShareTokenClaims } from '../../../resume-comments/bootstrap/bootstrap-credentials.ts'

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

async function read(
  changes: Record<string, unknown>,
  live = false,
  initialPolicy: Record<string, unknown> = {},
  request: {
    password?: string
    accessToken?: string
    knownContentRevision?: string
  } = {},
  projection: 'current' | 'sync' | 'conflict' = 'current',
) {
  const template = {
    templateId: !live
      ? 'fixed-fixture'
      : initialPolicy.password_hash
        ? 'protected-fixture'
        : changes.settings_revision
          ? 'revision-fixture'
          : 'fixture',
    templateVersion: 1,
  }

  const content = JSON.stringify({
    schemaVersion: 3,
    renderContract: 'declarative-page@1',
    templateId: template.templateId,
    version: 1,
    assets: [],
  })

  const source_kind = live ? 'current' : 'history'
  const queries = new Map<string, string>()
  const calls: string[] = []

  const sections = {
    order: ['basics', 'selfEvaluation', 'work_experience'],
    self_evaluation: { content: '测试正文' },
  }

  const rows: Record<string, unknown> = {
    resume_config: {
      ...sections,
      basics: { phone: '12345678901', name: '林' },
      template_binding: template,
      display_name: '简历',
    },
    official_resume_template_versions: {
      content,
      content_hash: sha256Hex(content),
    },
    resume_comment_threads: [],
    resume_shares: {
      ...policy,
      ...changes,
      ...initialPolicy,
      source_kind,
      user_id: 'owner',
      resume_id: 'resume',
      version: live ? { ...version, status: 'active' } : version,
      config: { updated_at: 'time', current_version_id: 1 },
      current_release: { id: 'release', release_no: 1 },
    },
    resume_share_releases: {
      snapshot: { ...sections, basics: { phone: '12345678901', name: '林' } },
      ...template,
      template_manifest: {
        ...template,
        definition: { document: [{ type: 'untrusted' }] },
      },
    },
    resume_comment_scopes: {
      id: 'scope',
      resume_id: 'resume',
      owner_user_id: 'owner',
      version_id: version.id,
      projection_reference_date: version.projection_reference_date,
      document_revision: 1,
      document_hash: buildCommentAnchorDocument(
        {
          ...sections,
          basics: {
            phone: '12345678901',
            name: projection === 'current' ? '林' : '旧',
          },
        },
        version.projection_reference_date,
      ).documentHash,
    },
  }

  const admin = {
    channel: () => ({ httpSend: async () => {}, unsubscribe: async () => {} }),
    rpc(name: string) {
      calls.push(name)

      if (
        name.endsWith('_password_attempt') ||
        name.endsWith('_password_attempts')
      )
        return { data: true, error: null }

      if (name === 'sync_live_resume_share_document' && projection === 'sync')
        return { data: { documentRevision: 2, eventSeq: 3 }, error: null }

      return { data: null, error: { code: 'P0409' } }
    },
    from(table: string) {
      calls.push(table)

      const result = () => ({
        data: rows[table],
        error:
          initialPolicy.purpose === 'showcase' &&
          table === 'resume_comment_scopes'
            ? new Error('注入评论查询故障')
            : null,
      })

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
    body: JSON.stringify({ refresh: true, ...request }),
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

  if (calls.includes(live ? 'resume_config' : 'resume_share_releases'))
    assert.doesNotMatch(
      queries.get(live ? 'resume_config' : 'resume_share_releases')!,
      /share:resume_shares!.*!inner\(.*show_phone/,
    )

  return { response, calls }
}

Deno.test(
  '设密展示链接可复查访问权，阅读凭据不能评论，改密后须重新验证',
  async () => {
    const password = 'fixture'

    const hidden = {
      purpose: 'showcase',
      password_hash: await hashPassword(password),
    }

    const first = await read(hidden, true, hidden, { password })
    const body = await first.response.json()

    assert.equal(
      first.calls.filter(
        (name) => name === 'consume_resume_share_password_attempt',
      ).length,
      2,
    )

    assert(body.read_access_token && !body.comment_access_token)

    const claims = await verifyCommentToken(
      body.read_access_token,
      'fixture-only'.repeat(3),
    )

    assert.throws(() => validateShareTokenClaims(claims), /访问凭证无效/)

    const refresh = {
      accessToken: body.read_access_token,
      knownContentRevision: body.content_revision,
    }

    const granted = await read(hidden, true, hidden, refresh)

    assert((await granted.response.json()).not_modified)
    assert.deepEqual(granted.calls, ['resume_shares'])

    const changed = {
      ...hidden,
      password_hash: await hashPassword('new-password'),
    }

    const denied = await read(changed, true, changed, refresh)

    assert.deepEqual(await denied.response.json(), { needPassword: true })

    const next = await read(hidden, true, hidden)

    assert.deepEqual(await next.response.json(), { needPassword: true })
    assert(!next.calls.includes('resume_config'))
  },
)

Deno.test(
  '配置与分享设置未变化时不读取正文或模板，隐藏联系方式立即生效',
  async () => {
    const hidden = { purpose: 'showcase', settings_revision: 1 }
    const result = await read(hidden, true)
    const knownContentRevision = (await result.response.json()).content_revision

    assert(knownContentRevision)

    const next = await read(hidden, true, {}, { knownContentRevision })

    assert.deepEqual(next.calls, ['resume_shares'])
    assert((await next.response.json()).not_modified)

    const changed = await read(
      { ...hidden, settings_revision: 2, show_phone: false },
      true,
      {},
      { knownContentRevision },
    )

    assert(
      !JSON.stringify(await changed.response.json()).includes('12345678901'),
    )
  },
)

function assertVisibleSections(snapshot: Record<string, unknown>) {
  assert.deepEqual(snapshot.order, [
    'basics',
    'self_evaluation',
    'work_experience',
  ])

  assert.deepEqual(snapshot.self_evaluation, { content: '测试正文' })
}

Deno.test('固定分享只读一次访问策略，按设置隐藏联系方式', async () => {
  const { response, calls } = await read({ show_phone: false })

  assert.equal(response.status, 200)

  assert.deepEqual(calls.slice(0, 2), [
    'resume_shares',
    'resume_share_releases',
  ])

  const result = await response.json()

  assert.equal(result.template_manifest.definition.templateId, 'fixed-fixture')
  assert.equal(result.template_manifest.definition.version, 1)
  assert(!JSON.stringify(result).includes('untrusted'))
  assert.equal(result.snapshot.basics.name, '林')
  assertVisibleSections(result.snapshot)
  assert(!JSON.stringify(result).includes('12345678901'))
  assert(!result.comment_access_token)
})

Deno.test('分享已关闭、设密或版本缺失时不返回正文', async () => {
  const closed = await read({ is_active: false })

  assert.equal(closed.response.status, 404)

  const password = await read({ password_hash: 'new' })

  assert.deepEqual(await password.response.json(), { needPassword: true })

  const changed = await read({ version_id: 2 })

  assert.equal(changed.response.status, 404)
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
    assertVisibleSections(result.snapshot)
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

Deno.test('实时分享正文与已保存的评论一致时不查线程、不写投影', async () => {
  const { response, calls } = await read({ allow_comments: true }, true)

  assert.equal(response.status, 200)
  assert.ok((await response.json()).comment_access_token)
  assert(!calls.includes('resume_comment_threads'))
  assert(!calls.includes('sync_live_resume_share_document'))
  assert(!calls.includes('ensure_resume_version_comment_scope'))
})

Deno.test('实时分享首次同步评论后，正文缓存标识使用同步后的修订', async () => {
  const { response } = await read(
    { allow_comments: true, settings_revision: 4 },
    true,
    {},
    {},
    'sync',
  )

  const result = await response.json()

  assert.equal(result.document_revision, 2)
  assert.equal(result.content_revision, '1:2:4:release:time')
})

Deno.test('实时评论投影发生版本冲突只提交一次，不轮询旧正文', async () => {
  const { response, calls } = await read(
    { allow_comments: true },
    true,
    {},
    {},
    'conflict',
  )

  assert.equal(response.status, 503)

  assert.equal(
    calls.filter((name) => name === 'sync_live_resume_share_document').length,
    1,
  )

  assert.equal(calls.filter((name) => name === 'resume_config').length, 1)
})

Deno.test('评论不可见的固定链接不应依赖评论查询', async () => {
  const hidden = {
    purpose: 'showcase',
    show_phone: false,
    allow_comments: false,
  }

  const { response, calls } = await read(hidden, false, hidden)

  assert.equal(response.status, 200)
  assert(!calls.includes('resume_comment_scopes'))
})

Deno.test('普通只读分享仍能查看讨论，正文允许评论时才签发读凭证', async () => {
  for (const initial of [{}, { show_email: false }]) {
    const { response, calls } = await read({}, false, initial)
    const result = await response.json()

    assert.equal(response.status, 200)

    if ('show_email' in initial) {
      assert(!result.comment_scope_id)
      assert(!result.comment_access_token)
      continue
    }

    assert.equal(result.comment_scope_id, 'scope')
    assert(result.comment_access_token)

    assert.equal(
      calls.filter((table) => table === 'resume_comment_scopes').length,
      1,
    )
  }
})
