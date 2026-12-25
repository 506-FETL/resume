import { progress } from './watch.mjs'
import { chromium } from '@playwright/test'
import { domains, requireState, verifyBusiness } from './gates.mjs'

export async function request(url, init = {}, allowed = [200]) {
  const response = await fetch(url, {
    ...init,
    redirect: 'manual',
    signal: AbortSignal.timeout(30000),
  })

  requireState(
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

  requireState(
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

    requireState(uuid.test(resume?.resume_id), '专用验收账户需要合成简历')

    const id = resume.resume_id

    const conversations = await read(
      'ai_conversations?select=id,metadata_revision&order=created_at.asc&limit=1',
    )

    const conversation = conversations[0]?.id

    requireState(uuid.test(conversation), '专用验收账户缺少助手会话')

    progress('回读分享、历史版本、助手、岗位和 ATS')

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

    progress('回读职业档案列表')

    const sources = await request(base + '/functions/v1/experience-sources', {
      method: 'POST',
      headers: { apikey: headers.apikey, authorization: headers.authorization },
      body: form,
    })

    const archive = await sources.json()

    requireState(
      Array.isArray(archive.items) &&
        Number.isInteger(archive.total) &&
        typeof archive.hasMore === 'boolean',
      '职业档案函数未返回有效列表',
    )

    verifyBusiness({ cards, history, receipts, conversations, messages })

    requireState(
      cards.some((card) => card.resume_id === id) &&
        jobs[0]?.board_rank &&
        reports[0]?.resume_id,
      '测试分享、岗位或 ATS 样本不完整',
    )
  } finally {
    progress('退出本次验收会话')

    await request(
      base + '/auth/v1/logout?scope=local',
      { method: 'POST', headers },
      [204],
    )
  }
}

export async function verifySite(origin, env, marker) {
  const host = new URL(origin).hostname
  const protectedUrl = !domains.includes(host)

  const site = protectedUrl ? '受保护部署' : '正式站'

  const headers = protectedUrl
    ? { 'x-vercel-protection-bypass': env.VERCEL_AUTOMATION_BYPASS_SECRET }
    : {}

  if (marker) {
    progress(site + ' 核对发布标记')

    const stamp = await request(origin + '/gresume-release.json', {
      headers: { ...headers, 'cache-control': 'no-cache' },
    })

    const served = await stamp.json()

    requireState(
      served.sha === marker.sha && served.run === marker.run,
      '实际资源与已验收产物不同',
    )
  }

  progress(site + ' 工作台接口')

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

  requireState(
    start.headers.get('cache-control')?.includes('no-store'),
    '工作台错误响应缓存设置不符',
  )

  progress(site + ' 文档预览接口')

  const view = await request(
    origin + '/api/experience-file-view',
    { method: 'POST', headers, body: '{}' },
    [401],
  )

  requireState(
    (await view.json()).error === '请先登录后查看资料。',
    '资料预览接口不符',
  )

  progress(site + ' 启动浏览器', 'browser')

  const browser = await chromium.launch({ timeout: 30_000 })

  try {
    for (const width of [390, 1440]) {
      const viewport = site + ' ' + width + 'px '

      progress(viewport + '打开页面', 'browser')

      const page = await browser.newPage({
        viewport: { width, height: 850 },
        serviceWorkers: 'block',
      })

      const pending = new Set()
      let resourceFailed = false
      let closing = false

      async function serve(route) {
        try {
          const response = await route.fetch({
            headers: { ...route.request().headers(), ...headers },
            maxRedirects: 0,
            timeout: 20_000,
          })

          if (response.status() >= 400) resourceFailed = true

          await route.fulfill({ response })
        } catch {
          resourceFailed = true
          await route.abort().catch(() => {})
        }
      }

      // 通行凭证只随已核实的候选域名请求发出，直到关页都不放行业务写入。
      await page.route('**/*', async (route) => {
        const req = route.request()

        if (closing || !['GET', 'HEAD', 'OPTIONS'].includes(req.method()))
          return route.abort().catch(() => {})
        if (new URL(req.url()).origin !== origin || !protectedUrl)
          return route.continue()

        const task = serve(route)

        pending.add(task)

        try {
          await task
        } finally {
          pending.delete(task)
        }
      })

      for (const path of ['/', '/workspace']) {
        progress(viewport + '访问 ' + path, 'browser')

        const res = await page.goto(origin + path, {
          waitUntil: 'domcontentloaded',
          timeout: 30_000,
        })

        requireState(
          res?.ok() && new URL(page.url()).origin === origin,
          '页面返回异常或跳转到其他站点',
        )

        const target =
          path === '/'
            ? page.locator('h1').first()
            : page.getByText('从示例开始', { exact: true }).first()

        progress(viewport + '核对页面内容 ' + path, 'browser')
        await target.waitFor({ state: 'visible', timeout: 25_000 })

        requireState(
          (await page.locator('script[src*="/assets/"]').count()) > 0,
          '缺少前端入口脚本',
        )
      }

      // 只等待已接手的下载。移除路由会放行迟到请求，且浏览器可能一直等不到解绑回执。
      progress(viewport + '结束网络请求', 'cleanup')
      closing = true
      await Promise.all(pending)
      requireState(!resourceFailed, '受保护的候选站资源读取失败')
      progress(viewport + '关闭页面', 'cleanup')
      await page.close()
    }
  } finally {
    progress(site + ' 关闭浏览器', 'cleanup')
    await browser.close()
  }
}
