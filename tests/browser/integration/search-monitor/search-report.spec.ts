import { expect, test } from '../../../support/playwright/test'
import { example } from '../../../../scripts/search-monitor/example'
import { renderReport } from '../../../../scripts/search-monitor/report'
import { period } from '../../../../scripts/search-monitor/model'

test.describe.configure({ timeout: 30_000 })

const urls = [
  'https://www.example.com/',
  'https://www.example.com/resume-templates',
  'https://www.example.com/jd-match',
]

const meta = { urls, site: urls[0], created: '2026-12-15T12:00:00Z' }

for (const width of [320, 375, 768, 1280]) {
  test('本机搜索报告离线可读，目录与键盘可用 · ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })

    const requests: string[] = []

    page.on('request', (request) => requests.push(request.url()))
    await page.context().setOffline(true)

    await page.setContent(
      renderReport({ ...meta, mode: 'demo', ...example(urls) }),
    )

    await expect(page.getByText('模拟数据 · 仅供演示')).toBeVisible()

    for (const link of await page.locator('nav a').all()) {
      const hash = await link.getAttribute('href')

      await link.click()
      await expect(page.locator(hash!)).toBeInViewport()
    }

    await page.locator('summary').focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('details table')).toBeVisible()

    expect(
      await page
        .locator('.scroll')
        .evaluateAll(
          (regions) =>
            regions.filter((region) => region.scrollWidth > region.clientWidth)
              .length,
        ),
    ).toBe(0)

    await page.keyboard.press('Enter')
    await expect(page.locator('details table')).toBeHidden()

    await expect(page.locator('#opportunities')).toContainText(
      '/resume-templates',
    )

    await expect(page.locator('#indexing')).toContainText('尚未识别')

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)

    await page.setContent(
      renderReport({
        ...meta,
        mode: 'csv',
        errors: [],
        inspections: [],
        current: period('2026-12-12'),
      }),
    )

    await expect(page.locator('#landing')).toContainText(
      '未取得网页与搜索词的联合数据',
    )

    await expect(page.locator('#indexing')).toContainText('暂无 URL 检查结果')
    expect(requests).toEqual([])
  })
}
