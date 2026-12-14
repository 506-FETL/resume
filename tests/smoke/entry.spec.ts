import { expect, test } from '@playwright/test'

const routes = [
  ['/', '进入工作台', 15],
  ['/resume', '导入旧简历', 140],
  ['/assistant', '登录开始对话', 96],
  ['/changelog', '更新日志', 100],
] as const

for (const [path, ready, budget] of routes) {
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
        : page.getByText(ready, { exact: true }).first()

    await expect(target).toBeVisible()

    if (path === '/resume' || path === '/' || path === '/assistant')
      await target.click({ trial: true })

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
        bytes: scripts.reduce((size, r) => size + r.decodedBodySize, 0),
        wasm: resources.some((r) => r.name.includes('.wasm')),
      }
    })

    await info.attach('首屏就绪时间和脚本开销', {
      body: JSON.stringify({ interactive, ...stats }),
      contentType: 'application/json',
    })

    expect(errors).toEqual([])
    expect(stats.wasm).toBe(false)
    expect(stats.js).toBeLessThanOrEqual(budget)
  })
}
