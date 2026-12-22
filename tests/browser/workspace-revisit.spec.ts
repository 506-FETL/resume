import { expect, test, type Page } from '@playwright/test'
import { ownerId, setupNetwork, signIn } from './page'

const endpoint = 'https://p0.invalid/rest/v1/'

const row = {
  resume_id: '00000000-0000-4000-8000-000000000010',
  type: 'default',
  display_name: '前端开发',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-05T00:00:00Z',
  parent_resume_id: null,
  template_binding: {
    source: 'official',
    templateId: 'default',
    templateVersion: 3,
  },
}

async function prepare(
  page: Page,
  baseURL: string | undefined,
  wait?: Promise<void>,
  signedIn = true,
) {
  if (signedIn) await signIn(page)

  await setupNetwork(page, baseURL)
  await page.routeWebSocket('**/*', () => {})

  await page.route(endpoint + '**', async (r) => {
    const u = new URL(r.request().url())
    const name = u.pathname.split('/').at(-1)

    if (name?.startsWith('official_resume_template_')) return r.fallback()
    if (name === 'dashboard_resume_cards') {
      await wait

      return r.fulfill({
        json: wait ? [] : [row],
        headers: {
          'content-range': wait ? '*/0' : '0-0/6',
          'access-control-expose-headers': 'content-range',
        },
      })
    }
    if (name === 'resume_config') {
      expect(u.searchParams.get('user_id')).toBe('eq.' + ownerId)
      expect(u.searchParams.get('resume_id')).toBe('eq.' + row.resume_id)

      return r.fulfill({
        json: [
          {
            ...row,
            basics: { name: '测试' },
            self_evaluation: { content: '未持久化的正文' },
          },
        ],
      })
    }
    if (name === 'get_app_github_stars')
      return r.fulfill({
        json: {
          repo: '506-fetl/resume',
          stars: 43,
          fetched_at: '2026-12-21T00:00:00Z',
          stale: false,
        },
      })

    return r.fulfill({ status: 503, json: { message: '测试统计失败' } })
  })
}

test('同账号新标签只展示摘要，空结果撤下，标题不当作总数', async ({
  page,
  context,
  baseURL,
}) => {
  await prepare(page, baseURL)
  await page.goto('/workspace')
  await expect(page.getByText('全部 6 份')).toBeVisible()

  const next = await context.newPage()
  let release!: () => void

  const held = new Promise<void>((done) => {
    release = done
  })

  await prepare(next, baseURL, held)

  const details: string[] = []

  next.on('request', (r) => {
    if (r.url().startsWith(endpoint + 'resume_config?')) details.push(r.url())
  })

  const fresh = next.waitForRequest(endpoint + 'dashboard_resume_cards?*')
  const edit = next.getByRole('button', { name: '编辑《前端开发》' })

  try {
    await next.goto('/workspace')
    await fresh
    await expect(edit).toBeVisible()
    await edit.click({ trial: true })
    expect(details).toEqual([])
    await expect(next.getByText('全部 6 份')).toHaveCount(0)

    const raw = await next.evaluate(() =>
      localStorage.getItem('gresume:recent-cards:v1'),
    )

    expect(raw).toContain('前端开发')
    expect(raw).not.toContain('未持久化的正文')
  } finally {
    release()
  }

  await expect(edit).toHaveCount(0)

  await expect(
    next.getByRole('heading', { name: '写第一份简历' }),
  ).toBeVisible()

  expect(
    await page.evaluate(() => localStorage.getItem('gresume:recent-cards:v1')),
  ).toBeNull()
})

test('登录刷新被阻塞时隐藏摘要和账号，提示等待并允许刷新重试', async ({
  page,
  context,
  baseURL,
}) => {
  await prepare(page, baseURL)
  await page.goto('/workspace')
  await expect(page.getByText('全部 6 份')).toBeVisible()
  await page.close()

  const next = await context.newPage()

  await prepare(next, baseURL, undefined, false)

  await next.addInitScript(() => {
    if (sessionStorage.getItem('retry')) return

    sessionStorage.setItem('retry', '1')

    const key = 'sb-p0-auth-token'
    const session = JSON.parse(localStorage.getItem(key)!)

    localStorage.setItem(key, JSON.stringify({ ...session, expires_at: 1 }))
  })

  let requests = 0
  let release!: () => void

  const held = new Promise<void>((resolve) => {
    release = resolve
  })

  next.on('request', (r) => {
    if (r.url().startsWith(endpoint + 'dashboard_resume_cards')) requests++
  })

  await next.route('https://p0.invalid/auth/v1/token*', async (route) => {
    await held
    await route.abort().catch(() => {})
  })

  try {
    await next.goto('/workspace')

    await expect(next.getByText('正在确认登录状态…')).not.toHaveClass(
      /sr-only/,
      { timeout: 8000 },
    )

    const retry = next.getByRole('button', { name: '刷新重试' })

    await expect(retry).toBeVisible({ timeout: 10000 })
    await expect(next.getByText('未登录')).toHaveCount(0)
    await expect(next.getByText('前端开发')).toHaveCount(0)
    expect(requests).toBe(0)
    await signIn(next)
    await retry.click()
    await expect(next.getByText('全部 6 份')).toBeVisible()
    expect(requests).toBe(1)
  } finally {
    release()
  }
})

test('手机回访时列表尚未返回也可进入对应简历的编辑器', async ({
  page,
  context,
  baseURL,
}) => {
  await prepare(page, baseURL)
  await page.goto('/workspace')
  await expect(page.getByText('全部 6 份')).toBeVisible()

  const next = await context.newPage()

  await next.setViewportSize({ width: 390, height: 844 })

  let release!: () => void

  const held = new Promise<void>((resolve) => {
    release = resolve
  })

  await prepare(next, baseURL, held)

  try {
    const reading = next.waitForRequest(endpoint + 'dashboard_resume_cards?*')

    await next.goto('/workspace')
    await reading
    await next.getByRole('button', { name: '编辑《前端开发》' }).click()
    await expect(next).toHaveURL(/\/resume\/editor$/)

    expect(
      await next.evaluate(
        () =>
          JSON.parse(localStorage.getItem('current-resume-storage')!).state
            .resumeId,
      ),
    ).toBe(row.resume_id)
  } finally {
    release()
  }
})

for (const width of [390, 1440]) {
  test(`无摘要时五项统计共用一次请求，挂起不拦住简历编辑（${width}）`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    await prepare(page, baseURL)

    const reads: string[] = []
    let release!: () => void

    const held = new Promise<void>((resolve) => {
      release = resolve
    })

    page.on('request', (request) => {
      if (!request.url().startsWith(endpoint)) return

      const name = new URL(request.url()).pathname.split('/').at(-1)!

      if (
        name.startsWith('get_dashboard_') ||
        name.startsWith('get_workspace_') ||
        name === 'resume_config_versions'
      )
        reads.push(name)
    })

    await page.route(endpoint + 'rpc/get_workspace_insights', async (route) => {
      expect(route.request().postDataJSON().p_owner_id).toBe(ownerId)
      await held
      await route.abort().catch(() => {})
    })

    try {
      await page.goto('/workspace')
      await expect(page.getByText('全部 6 份')).toBeVisible()

      if (width >= 768)
        await expect(
          page.locator('[data-resume-preview-state=ready]'),
        ).toContainText('未持久化的正文', { timeout: 15000 })
      else
        await expect(page.locator('[data-resume-preview-state]')).toHaveCount(0)

      const edit = page.getByRole('button', { name: '编辑《前端开发》' })

      await edit.click({ trial: true })
      expect(reads).toEqual(['get_workspace_insights'])
      await edit.click()
      await expect(page).toHaveURL(/\/resume\/editor/)
    } finally {
      release()
    }
  })
}

test('手机摘要换版后更新名称与来源，无需读取正文、字体和模板', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await prepare(page, baseURL)

  const details: string[] = []

  page.on('request', (r) => {
    if (
      /resume_config\?|official_resume_template_|noto-sans-sc|generate-preview|canonical-paged-document/.test(
        r.url(),
      )
    )
      details.push(r.url())
  })

  await page.goto('/workspace')
  await expect(page.getByText('全部 6 份')).toBeVisible()

  let release!: () => void

  const pending = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route(endpoint + 'dashboard_resume_cards?*', async (r) => {
    const fields = new URL(r.request().url()).searchParams.get('select')

    expect(fields).not.toContain('template_binding')
    await pending

    return r.fulfill({
      json: [
        {
          ...row,
          display_name: '新标题',
          updated_at: '2026-12-20T00:00:00Z',
          parent_resume_id: ownerId,
        },
      ],
      headers: {
        'content-range': '0-0/8',
        'access-control-expose-headers': 'content-range',
      },
    })
  })

  try {
    await page.reload({ waitUntil: 'domcontentloaded' })

    await expect(
      page.getByRole('button', { name: '编辑《前端开发》' }),
    ).toBeVisible()
  } finally {
    release()
  }

  await expect(page.getByText('全部 8 份')).toBeVisible()

  await expect(
    page.getByRole('button', { name: '编辑《新标题》' }),
  ).toBeVisible()

  await expect(page.getByText('岗位版本')).toBeVisible()
  await expect(page.getByText('前端开发')).toHaveCount(0)
  expect(details).toEqual([])
})

test('桌面往返工作台和我的简历，放大同一版本只读一次正文', async ({
  page,
  baseURL,
}) => {
  await prepare(page, baseURL)

  let details = 0

  await page.route(endpoint + 'rpc/get_resume_library_counts', (route) =>
    route.fulfill({
      json: { all: 1, roots: 1, variants: 0, readyVariants: 0, pending: 0 },
    }),
  )

  await page.route(endpoint + 'resume_config?*', (route) => {
    const query = new URL(route.request().url()).searchParams

    if (!query.has('resume_id')) return route.fulfill({ json: [row] })

    details++

    return route.fallback()
  })

  const ready = '[data-resume-preview-state=ready]'
  const body = '未持久化的正文'

  await page.goto('/workspace')
  await expect(page.locator('article ' + ready)).toContainText(body)
  await page.getByRole('button', { name: '查看全部简历' }).click()
  await expect(page.locator('[data-resume-row] ' + ready)).toContainText(body)
  await page.getByRole('button', { name: '放大预览前端开发' }).press('Enter')
  await expect(page.getByRole('dialog').locator(ready)).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByLabel('工作台', { exact: true }).click()
  await expect(page.locator('article ' + ready)).toContainText(body)
  expect(details).toBe(1)
})
