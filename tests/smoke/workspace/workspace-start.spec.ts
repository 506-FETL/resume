import { test, expect } from '@playwright/test'
import { setupNetwork } from '../../support/playwright/network'
import { ownerId } from '../../support/playwright/auth'

const session = {
  access_token: 'p0.access.token',
  refresh_token: 'renewed',
  token_type: 'bearer',
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  expires_in: 3600,
  user: {
    id: ownerId,
    aud: 'authenticated',
    app_metadata: {},
    user_metadata: {},
  },
}

const summary = {
  resume_id: '00000000-0000-4000-8000-000000000077',
  display_name: '已确认的云端标题',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-05T00:00:00Z',
  parent_resume_id: null,
  type: 'default',
  template_binding: {
    source: 'official',
    templateId: 'default',
    templateVersion: 3,
  },
}

for (const scenario of [
  '有效会话',
  '仅续期有效会话',
  '仅续期过期会话',
  '过期会话',
  '同域入口缺失',
  '续期后列表失败',
  '静态托管',
]) {
  test('工作台生产入口 ' + scenario, async ({ page, baseURL }) => {
    const valid = scenario.endsWith('有效会话')
    const enabled = scenario !== '静态托管'
    let starts = 0
    let refreshes = 0
    let lists = 0

    await setupNetwork(page, baseURL)
    await page.routeWebSocket('**/*', () => {})

    await page.addInitScript(
      ({ session, valid }) => {
        localStorage.setItem(
          'sb-p0-auth-token',
          JSON.stringify({
            ...session,
            refresh_token: 'old',
            expires_at: valid ? session.expires_at : 1,
          }),
        )
      },
      { session, valid },
    )

    // 同一套构建也验证静态站点和 Vercel 两种入口。
    await page.route('**/workspace', async (route) => {
      const res = await route.fetch()

      const html = (await res.text()).replace(
        /<meta name="workspace-start"[^>]*>/,
        '',
      )

      await route.fulfill({
        response: res,
        body: enabled
          ? html.replace(
              '</head>',
              '<meta name="workspace-start" content="' +
                (scenario.startsWith('仅续期') ? 'refresh' : '1') +
                '"></head>',
            )
          : html,
      })
    })

    await page.route('**/api/workspace-start', async (route) => {
      starts++

      const req = route.request()

      expect(req.method()).toBe('POST')
      expect(req.headers()['x-workspace-preview']).toBe('1')

      expect(req.postDataJSON()).toEqual(
        valid ? { owner: ownerId } : { refresh_token: 'old' },
      )

      expect(req.headers()['authorization']).toBe(
        valid ? 'Bearer p0.access.token' : undefined,
      )

      if (scenario === '同域入口缺失')
        return route.fulfill({ status: 404, body: '<html></html>' })

      const list =
        scenario === '续期后列表失败' ? null : { data: [summary], count: 1 }

      if (valid) return route.fulfill({ json: list })

      return route.fulfill({
        contentType: 'application/x-ndjson',
        body: JSON.stringify(session) + '\n' + JSON.stringify(list) + '\n',
      })
    })

    await page.route('https://p0.invalid/auth/v1/token*', async (route) => {
      refreshes++

      return route.fulfill({ json: session })
    })

    await page.route('https://p0.invalid/rest/v1/**', async (route) => {
      const path = new URL(route.request().url()).pathname

      if (path.includes('/official_resume_template_')) return route.fallback()
      if (path.endsWith('dashboard_resume_cards')) {
        lists++

        return route.fulfill({
          json: [summary],
          headers: {
            'content-range': '0-0/1',
            'access-control-expose-headers': 'content-range',
          },
        })
      }
      if (path.endsWith('/resume_config'))
        return route.fulfill({
          json: [{ ...summary, basics: { name: '示例' } }],
        })

      return route.fulfill({ status: 503, json: { message: '统计暂不可用' } })
    })

    await page.goto('/workspace')

    const edit = page.getByRole('button', { name: '编辑《已确认的云端标题》' })

    await expect(edit).toBeVisible()

    await expect(page.getByText('全部 1 份')).toBeVisible()
    await edit.click({ trial: true, timeout: 5000 })

    await expect(
      page.locator('[data-resume-preview-state=ready]'),
    ).toContainText('示例')

    const actual = await page.evaluate(() =>
      localStorage.getItem('sb-p0-auth-token'),
    )

    expect(actual).not.toContain(summary.display_name)
    expect(JSON.parse(actual!).refresh_token).toBe(valid ? 'old' : 'renewed')
    expect(starts).toBe(enabled && scenario !== '仅续期有效会话' ? 1 : 0)
    expect(refreshes).toBe(!enabled || scenario === '同域入口缺失' ? 1 : 0)

    expect(lists).toBe(
      ['有效会话', '过期会话', '仅续期过期会话'].includes(scenario) ? 0 : 1,
    )
  })
}

test('动效模块挂起时摘要仍能打开，导航无需等待页头挂载', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setupNetwork(page, baseURL)
  await page.routeWebSocket('**/*', () => {})

  await page.addInitScript(
    (value) => localStorage.setItem('sb-p0-auth-token', JSON.stringify(value)),
    session,
  )

  let release!: () => void

  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  let blocked = false
  let drawerRequested = false

  page.on('request', (request) => {
    if (request.url().includes('/drawer-')) drawerRequested = true
  })

  await page.route('**/workspace-motion-*.js', async (r) => {
    blocked = true
    await gate

    return r.continue()
  })

  await page.route('**/rest/v1/dashboard_resume_cards?*', (r) =>
    r.fulfill({
      json: [summary],
      headers: {
        'content-range': '0-0/1',
        'access-control-expose-headers': 'content-range',
      },
    }),
  )

  try {
    await page.goto('/workspace', { waitUntil: 'commit' })

    const card = page.getByRole('button', { name: '编辑《已确认的云端标题》' })

    await expect(card).toBeVisible({ timeout: 3500 })
    expect(blocked).toBe(true)
    await expect.poll(() => drawerRequested).toBe(true)
    await expect(page.locator('[data-sidebar=trigger]')).toHaveCount(0)
    await card.click({ noWaitAfter: true })
    await expect(page).toHaveURL(/\/resume\/editor/)

    expect(
      await page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('current-resume-storage')!).state
            .resumeId,
      ),
    ).toBe(summary.resume_id)
  } finally {
    release()
  }
})

for (const saveData of [false, true]) {
  test(
    '手机在摘要后空闲准备导航，节流模式只在操作时加载 ' + saveData,
    async ({ page, baseURL }) => {
      await setupNetwork(page, baseURL)
      await page.setViewportSize({ width: 390, height: 844 })
      await page.routeWebSocket('**/*', () => {})

      await page.addInitScript(
        ({ value, saveData }) => {
          localStorage.setItem('sb-p0-auth-token', JSON.stringify(value))

          Object.defineProperty(navigator, 'connection', {
            value: { saveData },
          })
        },
        { value: session, saveData },
      )

      const scripts: string[] = []

      page.on('request', (r) => {
        if (r.resourceType() === 'script')
          scripts.push(new URL(r.url()).pathname)
      })

      let release!: () => void

      const gate = new Promise<void>((resolve) => {
        release = resolve
      })

      await page.route('**/rest/v1/dashboard_resume_cards?*', async (r) => {
        await gate

        return r.fulfill({
          json: [summary],
          headers: {
            'content-range': '0-0/1',
            'access-control-expose-headers': 'content-range',
          },
        })
      })

      await page.route('**/rest/v1/rpc/get_app_github_stars', (r) =>
        r.fulfill({
          json: {
            repo: '506-fetl/resume',
            stars: 14,
            stale: false,
            fetched_at: '2026-12-21T00:00:00Z',
          },
        }),
      )

      const drawers = () => scripts.filter((file) => file.includes('/drawer-'))
      const trigger = page.getByRole('button', { name: '切换导航栏' })

      try {
        await page.goto('/workspace', { waitUntil: 'domcontentloaded' })
        await expect(trigger).toBeVisible()
        expect(drawers()).toHaveLength(0)
      } finally {
        release()
      }

      await expect(page.getByRole('link', { name: /14 颗星/ })).toBeVisible()

      if (!saveData) await expect.poll(drawers).toHaveLength(1)

      await page.waitForLoadState('networkidle')
      expect(drawers()).toHaveLength(saveData ? 0 : 1)

      expect(
        scripts.filter((file) => /\/(nav-user|star-count)-/.test(file)),
      ).toEqual([])

      await trigger.click()
      await expect(page.getByRole('dialog', { name: '主导航' })).toBeVisible()
      expect(drawers()).toHaveLength(1)
    },
  )
}
