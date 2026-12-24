import { expect, test } from '@playwright/test'

const routes = [
  ['/', '进入工作台', 8, 455_000],
  ['/workspace', '从示例开始', 46, 1_050_000],
  ['/resume', '导入旧简历', 52, 1_120_000],
  ['/assistant', '登录开始对话', 34, 940_000],
  ['/experience', '登录整理档案', 38, 940_000],
  ['/share', '登录管理链接', 34, 940_000],
  ['/tracker', '登录查看进度', 34, 940_000],
  ['/history', '登录查看版本', 38, 940_000],
  ['/optimize', '登录检查简历', 34, 940_000],
  ['/changelog', '更新日志', 24, 980_000],
  ['/login', '邮箱', 36, 960_000],
] as const

for (const [path, ready, budget, maxBytes] of routes) {
  test('生产包首屏 ' + path, async ({ page, baseURL }, info) => {
    const errors: string[] = []

    page.on('pageerror', (e) => errors.push(e.name))

    await page.route('**/*', (r) =>
      new URL(r.request().url()).origin === baseURL ? r.continue() : r.abort(),
    )

    await page.goto(path, { waitUntil: 'domcontentloaded' })

    const target =
      path === '/changelog'
        ? page.getByRole('heading', { name: ready, exact: true }).first()
        : path === '/login'
          ? page.getByLabel(ready, { exact: true })
          : page.getByText(ready, { exact: true }).first()

    await expect(target).toBeVisible()

    if (path !== '/changelog') await target.click({ trial: true })

    const interactive = await page.evaluate(() => Math.round(performance.now()))

    await page.waitForLoadState('networkidle')

    const stats = await page.evaluate(() => {
      const resources = performance.getEntriesByType(
        'resource',
      ) as PerformanceResourceTiming[]

      const scripts = resources.filter((r) =>
        new URL(r.name).pathname.endsWith('.js'),
      )

      return {
        js: scripts.length,
        uniqueScripts: new Set(scripts.map((script) => script.name)).size,
        bytes: scripts.reduce((size, r) => size + r.decodedBodySize, 0),
        transfer: scripts.reduce((size, r) => size + r.transferSize, 0),
        appStyles: resources.filter((r) =>
          /\/workspace-app-[^/]+\.css$/.test(r.name),
        ).length,
        sharedButton: scripts.some((r) => r.name.includes('/common-ui-')),
        workspace: scripts.some((r) => r.name.includes('/workspace-app-')),
        wasm: resources.some((r) => r.name.includes('.wasm')),
      }
    })

    await info.attach('首屏就绪时间和脚本开销', {
      body: JSON.stringify({ interactive, ...stats }),
      contentType: 'application/json',
    })

    expect(errors).toEqual([])
    expect(stats.wasm).toBe(false)

    if (path === '/') expect(stats.sharedButton).toBe(false)

    expect(stats.workspace).toBe(path !== '/')
    expect(stats.appStyles).toBe(path === '/' ? 0 : 1)
    expect(stats.js).toBe(stats.uniqueScripts)
    expect(stats.bytes).toBeLessThanOrEqual(maxBytes)
    expect(stats.js).toBeLessThanOrEqual(budget)
  })
}

test('工作台先预加载认证与数据，其他入口保留原有渲染器提示', async ({
  request,
}) => {
  const app = await (await request.get('/workspace')).text()
  const home = await (await request.get('/')).text()

  expect(home).toMatch(/rel="modulepreload"[^>]*client-[^"]+\.js/)

  expect(app).not.toMatch(
    /rel="modulepreload"[^>]*(client|workspace-app|workspace-ui|workspace-motion|workspace-runtime)-[^"]+\.js/,
  )

  expect(app).toMatch(/rel="modulepreload"[^>]*dashboard-data-[^"]+\.js/)
  expect(app).toMatch(/rel="modulepreload"[^>]*workspace-session-[^"]+\.js/)

  const library = await (await request.get('/resume')).text()
  const changelog = await (await request.get('/changelog')).text()

  for (const entry of [home, app, library, changelog]) {
    expect(entry).not.toMatch(
      /rel="modulepreload"[^>]*assets\/(template-source|template-definition|resume-schema)-/,
    )
  }

  for (const entry of [library, changelog]) {
    expect(entry).toMatch(/rel="modulepreload"[^>]*client-[^"]+\.js/)
    expect(entry).toMatch(/rel="modulepreload"[^>]*workspace-app-[^"]+\.js/)
  }

  for (const entry of [app, library]) {
    expect(entry).toMatch(/rel="modulepreload"[^>]*first-resume-[^"]+\.js/)
  }

  for (const entry of [home, changelog]) {
    expect(entry).not.toMatch(/rel="modulepreload"[^>]*first-resume-/)
  }

  // 列表入口只提前发现卡片加载器，用户身份和索引还未确认时不拉取卡片实现。
  expect(library).toMatch(/rel="modulepreload"[^>]*assets\/cards-[^"]+\.js/)
  expect(library).not.toMatch(/rel="modulepreload"[^>]*assets\/resume-cards-/)
  expect(app).toContain("sheet.rel = 'stylesheet'")
  expect(app).toMatch(/sheet.href = '\/assets\/workspace-app-[^']+\.css'/)
  expect(app).not.toMatch(/dashboard-shell-|editor-workspace-|\.wasm/)
  expect(home).not.toMatch(/workspace-app-|workspace-session-|dashboard-shell-/)
})
