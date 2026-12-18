import { expect, test } from '@playwright/test'
import { buildResumeSnapshot } from '@/lib/supabase/resume/history/build-snapshot'
import { definition } from '../browser/template'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

const entries = [
  ['/workspace', '从示例开始', 40, 1_015_000],
  ['/resume', '导入旧简历', 50, 1_095_000],
  ['/login', '邮箱', 32, 880_000],
  ['/assistant', '登录开始对话', 26, 860_000],
] as const

for (const [path, label, budget, maxBytes] of entries) {
  test('手机直达后可立即使用主导航 ' + path, async ({ page, baseURL }) => {
    const errors: string[] = []

    page.on('pageerror', (e) => errors.push(e.name))

    await page.route('**/*', (route) =>
      new URL(route.request().url()).origin === baseURL
        ? route.continue()
        : route.abort(),
    )

    await page.goto(path)

    const target =
      path === '/login'
        ? page.getByLabel(label, { exact: true })
        : page.getByText(label, { exact: true }).first()

    await expect(target).toBeVisible()
    await page.waitForLoadState('networkidle')

    const stats = await page.evaluate(() => {
      const resources = performance.getEntriesByType(
        'resource',
      ) as PerformanceResourceTiming[]

      const scripts = resources.filter((r) => r.name.endsWith('.js'))

      return {
        count: scripts.length,
        bytes: scripts.reduce((sum, r) => sum + r.decodedBodySize, 0),
        drawer: scripts.some((r) => r.name.includes('/drawer-')),
        wasm: resources.some((r) => r.name.includes('.wasm')),
      }
    })

    expect.soft(stats.count).toBeLessThanOrEqual(budget)
    expect.soft(stats.bytes).toBeLessThanOrEqual(maxBytes)
    expect(stats.wasm || stats.drawer).toBe(false)

    const trigger = page.getByRole('button', { name: '切换导航栏' })

    await trigger.tap()

    const nav = page.getByRole('dialog', { name: '主导航' })

    await expect(nav.getByRole('link', { name: '我的简历' })).toBeVisible()
    await nav.getByRole('button', { name: /未登录/ }).tap()
    await expect(page.getByRole('menuitem', { name: '账户设置' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toBeHidden()
    await page.keyboard.press('Escape')
    await expect(nav).toBeHidden()
    await expect(trigger).toBeFocused()
    expect(errors).toEqual([])
  })
}

test('手机首次展开时账户分包失败，主导航可用且能就地重试', async ({
  page,
  baseURL,
}) => {
  let attempts = 0
  let fail!: () => void

  const gate = new Promise<void>((resolve) => {
    fail = resolve
  })

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())

    if (url.origin !== baseURL) return route.abort()

    if (url.pathname.includes('/nav-user-')) {
      attempts += 1

      if (!url.searchParams.has('component_retry')) {
        await gate

        return route.fulfill({ status: 503, body: '' })
      }
    }

    return route.continue()
  })

  await page.goto('/login')
  await page.waitForLoadState('networkidle')
  expect(attempts).toBe(0)
  await page.getByRole('button', { name: '切换导航栏' }).tap()

  const nav = page.getByRole('dialog', { name: '主导航' })

  await expect(nav.getByRole('link', { name: '我的简历' })).toBeVisible()
  fail()
  await nav.getByRole('button', { name: '重试加载账户菜单' }).tap()
  await nav.getByRole('button', { name: /未登录/ }).tap()
  await expect(page.getByRole('menuitem', { name: '账户设置' })).toBeVisible()
  expect(attempts).toBe(2)
})

test('分享阅读器下载失败后可重试，不重复读取简历', async ({
  page,
  baseURL,
}) => {
  let reads = 0
  let restored = false
  let retries = 0

  const snapshot = buildResumeSnapshot({
    basics: { name: '验收读者' },
    templateBinding: {
      source: 'official',
      templateId: definition.templateId,
      templateVersion: definition.version,
    },
  })

  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())

    if (url.pathname === '/functions/v1/resume-share') {
      reads += 1

      return route.fulfill({
        json: {
          snapshot,
          source_kind: 'history',
          template_manifest: {
            schemaVersion: 3,
            templateId: definition.templateId,
            templateVersion: definition.version,
            definition,
            assets: [],
          },
        },
      })
    }

    if (url.origin !== baseURL) return route.abort()

    if (url.pathname.includes('/share-reader-')) {
      if (!restored) return route.fulfill({ status: 503, body: '' })

      retries += 1
    }

    return route.continue()
  })

  await page.goto('/share/view/retry')
  await expect(page.getByRole('alert')).toHaveText('暂时无法加载简历阅读区')
  restored = true
  await page.getByRole('button', { name: '重试' }).tap()

  await expect(page.getByRole('main', { name: '简历阅读区' })).toContainText(
    '验收读者',
  )

  expect(retries).toBe(1)
  expect(reads).toBe(1)
})

test('分享页先查访问状态，阅读器慢时密码框仍可用，密码错误后保留焦点', async ({
  page,
  baseURL,
}) => {
  const requests: string[] = []
  let attempts = 0
  let initial = 0
  let finish!: () => void

  const gate = new Promise<void>((resolve) => {
    finish = resolve
  })

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())

    if (url.pathname === '/functions/v1/resume-share') {
      attempts += 1

      if (attempts === 1) initial = requests.length

      return route.fulfill({
        json: {
          needPassword: true,
          error: attempts > 1 ? 'wrong_password' : undefined,
        },
      })
    }

    if (url.origin !== baseURL) return route.abort()

    if (url.pathname.endsWith('.js')) requests.push(url.pathname)
    if (url.pathname.includes('canonical-paged-document-')) await gate

    return route.continue()
  })

  await page.goto('/share/view/mobile-test')

  const input = page.getByLabel('访问密码')

  await expect(input).toBeEditable()
  expect(initial).toBeLessThanOrEqual(24)
  await input.fill('合成密码')

  await expect
    .poll(() =>
      requests.some((url) => url.includes('canonical-paged-document-')),
    )
    .toBe(true)

  expect(attempts).toBe(1)
  await input.press('Enter')
  await expect(page.getByText('密码错误，请重试。')).toBeVisible()
  await expect(input).toHaveValue('合成密码')
  await expect(input).toBeFocused()
  expect(attempts).toBe(2)
  finish()
  await page.waitForLoadState('networkidle')

  expect(requests.length).toBeLessThanOrEqual(45)

  expect(
    requests.filter((url) =>
      /dashboard-shell-|comment-provider-|editor-workspace-/.test(url),
    ),
  ).toEqual([])
})
