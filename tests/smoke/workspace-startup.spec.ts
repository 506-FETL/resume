import { expect, test } from '@playwright/test'

test('工作台 HTML 先发现数据模块和匿名连接提示，其他页面不预取', async ({
  request,
}) => {
  const workspace = await (await request.get('/workspace')).text()

  expect(workspace).toMatch(
    /rel="preconnect" crossorigin href="https?:\/\/[^"/]+"/,
  )

  expect(workspace).toMatch(/rel="modulepreload"[^>]+assets\/dashboard-data-/)
  expect(workspace).not.toMatch(/workspace-motion-|workspace-runtime-/)

  for (const route of ['/', '/resume', '/login']) {
    const html = await (await request.get(route)).text()

    expect(html).not.toMatch(/dashboard-data-|id="workspace-opening"/)
  }
})

test('入口脚本和主样式未到时已有工作台首屏，入口失败能刷新', async ({
  page,
  baseURL,
}) => {
  let release!: () => void

  const pending = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())

    if (url.origin !== baseURL) return route.abort()
    if (url.pathname.includes('/site-entry-')) {
      await pending

      return route.fulfill({ status: 503, body: '' })
    }
    if (/workspace-app-.*css/.test(url.pathname)) await pending

    return route.continue()
  })

  try {
    await page.goto('/workspace', { waitUntil: 'commit' })

    const opening = page.locator('#workspace-opening')

    await expect(opening).toBeVisible({ timeout: 2500 })
    await expect(opening).toContainText('最近简历')
    await expect(opening).not.toContainText('未登录')
    await expect(opening).not.toContainText('写第一份简历')
  } finally {
    release()
  }

  await expect(page.getByRole('alert')).toContainText('页面未能加载')
  await expect(page.getByRole('button', { name: '刷新重试' })).toBeVisible()
})
