import assert from 'node:assert/strict'

export const primary = 'https://www.506resume.cc'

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
    const uuid = /^[0-9a-f-]{36}$/i

    const [resume] = await read(
      'resume_config?select=resume_id&order=created_at.asc&limit=1',
    )

    assert(uuid.test(resume?.resume_id), '专用验收账户需要合成简历')

    const id = resume.resume_id

    const conversations = await read(
      'ai_conversations?select=id,metadata_revision&order=created_at.asc&limit=1',
    )

    const conversation = conversations[0]?.id

    assert(uuid.test(conversation), '专用验收账户缺少助手会话')

    const [cards, history, receipts, messages, jobs, reports] =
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
        read('rpc/pending_resume_restores', { p_resume_id: id }),
        read(
          'ai_messages?select=revision&conversation_id=eq.' +
            conversation +
            '&limit=1',
        ),
        read('company?select=id,board_rank&limit=1'),
        read('ats?select=id,resume_id&limit=1'),
      ])

    const form = new FormData()

    form.set('input', JSON.stringify({ action: 'list', limit: 1, offset: 0 }))

    const sources = await request(base + '/functions/v1/experience-sources', {
      method: 'POST',
      headers: { apikey: headers.apikey, authorization: headers.authorization },
      body: form,
    })

    const archive = await sources.json()

    assert(
      Array.isArray(archive.items) &&
        Number.isInteger(archive.total) &&
        typeof archive.hasMore === 'boolean',
      '职业档案函数未返回有效列表',
    )

    verifyBusiness({ cards, history, receipts, conversations, messages })

    assert(
      cards.some((card) => card.resume_id === id) &&
        jobs[0]?.board_rank &&
        reports[0]?.resume_id,
      '测试分享、岗位或 ATS 样本不完整',
    )
  } finally {
    await request(
      base + '/auth/v1/logout?scope=local',
      { method: 'POST', headers },
      [204],
    )
  }
}

export function verifyBusiness({
  cards,
  history,
  receipts,
  conversations,
  messages,
}) {
  const one = (items, field) =>
    Array.isArray(items) &&
    items.length > 0 &&
    items.every((item) => Number.isSafeInteger(item[field]))

  assert(one(cards, 'settings_revision'), '需要带设置修订号的测试分享')

  assert(
    one(history?.items, 'version_no') &&
      Array.isArray(receipts) &&
      receipts.every(
        (row) =>
          typeof row.operation_id === 'string' &&
          typeof row.still_current === 'boolean',
      ),
    '历史版本或恢复回执不符',
  )

  assert(
    one(conversations, 'metadata_revision') && one(messages, 'revision'),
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

  const start = await request(
    origin + '/api/workspace-start',
    {
      method: 'POST',
      headers: {
        ...headers,
        'content-type': 'application/json',
        'x-workspace-start': '1',
      },
      body: '{}',
    },
    [400],
  )

  assert(
    start.headers.get('cache-control')?.includes('no-store'),
    '工作台错误响应缓存设置不符',
  )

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
