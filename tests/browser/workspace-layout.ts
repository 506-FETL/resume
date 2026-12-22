import { expect, type Locator, type Page } from '@playwright/test'

export async function checkWorkspaceLayout(
  page: Page,
  cards: Locator,
  trend: Locator,
) {
  const fonts: string[] = []

  page.on('request', (request) => {
    if (
      request.resourceType() === 'font' &&
      /noto-sans-sc|tinos/.test(request.url())
    )
      fonts.push(request.url())
  })

  for (const width of [1440, 1024, 768, 767, 390, 320, 1440]) {
    await page.setViewportSize({ width, height: 844 })

    if (width >= 768) {
      const papers = cards.locator('[data-resume-preview-state=ready]')

      await expect(papers).toHaveText([/第二份/, /第一份/], { timeout: 15000 })

      await expect(
        papers.locator('[data-resume-runtime-root]').first(),
      ).toHaveCSS('font-family', /system-ui/)

      expect(fonts).toEqual([])
    } else {
      await expect(cards.locator('[data-resume-preview-state]')).toHaveCount(0)
      await expect(cards.locator('.recent-icon')).toHaveCount(2)
    }

    const rects = await cards.evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().toJSON()),
    )

    if (width >= 768) {
      expect(rects[0].right).toBeLessThanOrEqual(rects[1].x)
      expect(rects[0].y).toBeCloseTo(rects[1].y, 0)
    } else {
      expect(rects[0].bottom).toBeLessThanOrEqual(rects[1].y)
      expect(rects[0].x).toBeCloseTo(rects[1].x, 0)
    }

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)

    if (width >= 1280) {
      const history = await page
        .getByRole('heading', { name: '最近动态' })
        .boundingBox()

      expect(
        Math.abs(history!.y - (await trend.boundingBox())!.y),
      ).toBeLessThan(20)
    }
  }
}
