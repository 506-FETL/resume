import assert from 'node:assert/strict'

export const primary = 'https://www.506resume.cc'

// 隔离迁移预演也读取同一组真实字段，避免生产才发现字段已被删除。
export const businessProjections = {
  resume_config: 'resume_id,created_at',
  ai_conversations: 'id,title,resume_id,created_at,updated_at',
  ai_messages: 'revision,conversation_id',
  ats: 'id,resume_id',
}

const uuid = /^[0-9a-f-]{36}$/i

const projection = (table, query = '') =>
  table + '?select=' + businessProjections[table] + query

export async function request(url, init = {}, allowed = [200]) {
  const response = await fetch(url, {
    ...init,
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
  })

  assert(
    allowed.includes(response.status),
    new URL(url).pathname + ' 返回 ' + response.status,
  )

  return response
}

export async function business(env) {
  const base = 'https://' + env.SUPABASE_PROJECT_REF + '.supabase.co'

  const headers = {
    apikey: env.SUPABASE_PUBLISHABLE_KEY,
    'content-type': 'application/json',
  }

  const login = await request(base + '/auth/v1/token?grant_type=password', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email: env.SMOKE_EMAIL,
      password: env.SMOKE_PASSWORD,
    }),
  })

  const session = await login.json()

  assert(
    session.access_token && session.user?.email === env.SMOKE_EMAIL,
    '专用验收账户不匹配',
  )

  headers.authorization = 'Bearer ' + session.access_token

  const read = async (path, params) => {
    const init = params ? { method: 'POST', body: JSON.stringify(params) } : {}

    const response = await request(base + '/rest/v1/' + path, {
      ...init,
      headers,
    })

    return response.json()
  }

  try {
    const [resume] = await read(
      projection('resume_config', '&order=created_at.asc&limit=1'),
    )

    assert(uuid.test(resume?.resume_id), '专用验收账户需要合成简历')

    const id = resume.resume_id

    const conversations = await read(
      projection('ai_conversations', '&order=created_at.asc&limit=1'),
    )

    const conversation = conversations[0]?.id

    assert(uuid.test(conversation), '专用验收账户缺少助手会话')

    const [cards, history, messages, jobs, reports, sources] =
      await Promise.all([
        read('rpc/get_share_management_cards', {
          p_keyword: '',
          p_resume_ids: [id],
          p_status: 'all',
          p_page: 1,
        }),
        read('rpc/list_history_version_page', {
          p_resume_id: id,
          p_keyword: '',
          p_source: 'all',
          p_milestone_only: false,
          p_oldest_first: false,
          p_page: 0,
        }),
        read(
          projection(
            'ai_messages',
            '&conversation_id=eq.' + conversation + '&limit=1',
          ),
        ),
        read('rpc/get_tracker_job_page', {
          p_archived: false,
          p_board: true,
          p_limit: 1,
        }),
        read(projection('ats', '&limit=1')),
        read('rpc/list_experience_sources', {
          p_query: '',
          p_kind: null,
          p_offset: 0,
        }),
      ])

    const archive = sources[0]

    assert(
      Array.isArray(archive?.items) && Number.isInteger(archive.total),
      '职业档案列表返回值异常',
    )

    const missing = await request(
      base + '/functions/v1/experience-sources',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'read',
          sourceId: crypto.randomUUID(),
          offset: 0,
        }),
      },
      [404],
    )

    assert.equal(
      (await missing.json()).code,
      'source_not_found',
      '职业档案读取接口异常',
    )

    verifyBusiness({ resumeId: id, cards, history, conversations, messages })

    assert(
      uuid.test(jobs[0]?.id) && Number.isFinite(Date.parse(jobs[0].created_at)),
      '专用验收账户缺少有效岗位',
    )

    assert(reports[0]?.resume_id === id, '未读到验收简历的 ATS 记录')
  } finally {
    await request(
      base + '/auth/v1/logout?scope=local',
      { method: 'POST', headers },
      [204],
    )
  }
}

export function verifyResume(resumeId, cards, history) {
  assert(Array.isArray(cards), '分享列表返回值异常')
  assert(cards.length, '未读到测试分享，请核对验收账户的停用分享及读取权限')

  for (const card of cards) {
    assert(card?.resume_id === resumeId, '测试分享与验收简历不匹配')

    assert(
      Number.isSafeInteger(card.settings_revision) &&
        card.settings_revision >= 0,
      '测试分享缺少有效的设置修订号',
    )

    assert(card.is_active === false, '测试分享必须保持停用')
  }

  assert(
    Array.isArray(history?.items) &&
      history.items.length > 0 &&
      history.items.every((item) => Number.isSafeInteger(item?.version_no)) &&
      !('pending' in history),
    '历史版本列表返回值异常',
  )
}

export function verifyBusiness({
  resumeId,
  cards,
  history,
  conversations,
  messages,
}) {
  verifyResume(resumeId, cards, history)

  assert(
    Array.isArray(conversations) &&
      conversations.length > 0 &&
      conversations.every(
        (row) =>
          uuid.test(row.id) &&
          typeof row.title === 'string' &&
          (row.resume_id === null || uuid.test(row.resume_id)) &&
          Number.isFinite(Date.parse(row.created_at)) &&
          Number.isFinite(Date.parse(row.updated_at)),
      ) &&
      Array.isArray(messages) &&
      messages.length > 0 &&
      messages.every((message) => Number.isSafeInteger(message?.revision)),
    '助手会话或消息无法验证',
  )
}

export async function marker(origin = primary, headers = {}) {
  const response = await request(origin + '/gresume-release.json', {
    headers: { ...headers, 'cache-control': 'no-cache' },
  })

  const served = await response.json()

  assert(
    /^[0-9a-f]{40}$/.test(served.sha) && /^\d+$/.test(served.run),
    '无有效发布标记',
  )

  return served
}

export async function checkMarker(origin = primary, headers = {}) {
  const served = await marker(origin, headers)

  assert(
    served.sha === process.env.GITHUB_SHA &&
      served.run === process.env.GITHUB_RUN_ID,
    '实际资源与已验收产物不同',
  )
}

async function page(origin, path, headers) {
  const html = await (await request(origin + path, { headers })).text()

  const script = html.match(
    /<script[^>]+src="(\/assets\/[a-zA-Z0-9_.-]+\.js)"/,
  )?.[1]

  assert(
    script &&
      html.includes(
        path === '/' ? 'id="home-title"' : 'id="workspace-opening"',
      ),
    path + ' 缺少页面或入口脚本',
  )

  const js = await request(origin + script, { headers })

  assert(
    js.headers.get('content-type')?.includes('javascript'),
    '脚本响应类型异常',
  )

  await js.body?.cancel()
}

export async function verifySite(origin = primary, headers = {}) {
  await checkMarker(origin, headers)

  await Promise.all([
    page(origin, '/', headers),
    page(origin, '/workspace', headers),
  ])

  const view = await request(
    origin + '/api/experience-file-view',
    { method: 'POST', headers, body: '{}' },
    [401],
  )

  assert(
    (await view.json()).error === '请先登录后查看资料。',
    '资料预览接口不符',
  )
}

if (import.meta.main) {
  const env = process.env

  if (process.argv[2] === '--backend') {
    assert(
      /^[a-z]{20}$/.test(env.SUPABASE_PROJECT_REF) &&
        env.SMOKE_EMAIL &&
        env.SMOKE_PASSWORD &&
        env.SUPABASE_PUBLISHABLE_KEY,
      '缺少专用验收凭据',
    )

    await business(env)
  } else {
    assert(
      process.argv[2] === '--candidate' && env.VERCEL_AUTOMATION_BYPASS_SECRET,
      '缺少候选保护凭据',
    )

    await verifySite(new URL(env.CANDIDATE_URL).origin, {
      'x-vercel-protection-bypass': env.VERCEL_AUTOMATION_BYPASS_SECRET,
    })
  }
}
