import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { checkMarker, primary } from './verify-http.mjs'

export async function smoke(origin = primary) {
  await checkMarker(origin)

  const browser = await chromium.launch({ timeout: 20000 })

  try {
    for (const width of [390, 1440]) {
      process.stdout.write('巡检 ' + origin + ' ' + width + 'px\n')

      const page = await browser.newPage({
        viewport: { width, height: 850 },
        serviceWorkers: 'block',
      })

      const failures = []

      page.on('pageerror', () => failures.push('脚本异常'))

      page.on('response', (res) => {
        if (
          ['script', 'stylesheet', 'font'].includes(
            res.request().resourceType(),
          ) &&
          res.status() >= 400
        )
          failures.push(res.status())
      })

      await page.route('**/*', (route) =>
        ['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())
          ? route.continue()
          : route.abort(),
      )

      for (const path of ['/', '/workspace']) {
        const response = await page.goto(origin + path, {
          waitUntil: 'domcontentloaded',
          timeout: 20000,
        })

        assert(response?.ok() && page.url() === origin + path, '正式站跳转异常')

        const target =
          path === '/'
            ? page.locator('h1').first()
            : page.getByText('从示例开始', { exact: true }).first()

        await target.waitFor({ state: 'visible', timeout: 15000 })

        await page
          .locator('#workspace-opening')
          .waitFor({ state: 'detached', timeout: 15000 })

        assert(!failures.length, '页面脚本或静态资源异常')
      }

      await page.close()
    }
  } finally {
    await browser.close()
  }

  await checkMarker(origin)
}

if (import.meta.main) await smoke()
