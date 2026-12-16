import { expect, test } from '@playwright/test'

interface Shift extends PerformanceEntry {
  value: number
  hadRecentInput: boolean
}

for (const [width, reduced] of [
  [390, false],
  [1440, false],
  [320, true],
] as const) {
  test('首页慢脚本接管不移动封面 ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })

    await page.emulateMedia({
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    })

    await page.addInitScript(() => {
      let start = 0
      let last = 0
      let score = 0
      let max = 0

      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Shift[]) {
          if (entry.hadRecentInput) continue

          const time = entry.startTime

          if (!score || time - last >= 1000 || time - start >= 5000) {
            start = time
            score = 0
          }

          last = time
          score += entry.value
          max = Math.max(max, score)
        }
      })

      observer.observe({ type: 'layout-shift', buffered: true })
      Object.defineProperty(window, 'homeCLS', { get: () => max })
    })

    let release!: () => void

    const gate = new Promise<void>((resolve) => {
      release = resolve
    })

    await page.route('**/*.js', async (route) => {
      await gate
      await route.continue()
    })

    const still = page.locator('.cover-origin use').first()
    const drawing = page.locator('.story-drawing > svg')
    const links = page.locator('header nav a')

    try {
      await page.goto('/', { waitUntil: 'commit' })
      await expect(page.locator('h1')).toBeVisible()

      await page.evaluate(async () => {
        await document.fonts.ready

        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        )
      })

      await expect(still).toBeVisible()
      await expect(drawing).toBeHidden()
      await expect(links).toHaveText(['简历模板', '简历范例', 'AI 简历优化'])

      for (const link of await links.all())
        await expect(link).toBeInViewport({ ratio: 1 })

      expect(
        await page.evaluate(() => document.body.scrollWidth),
      ).toBeLessThanOrEqual(width)
    } finally {
      release()
    }

    await page.waitForLoadState('networkidle')
    await expect(still).toBeHidden()
    await expect(drawing).toBeVisible()
    await expect(page.locator('[data-cover-front]')).toBeInViewport()

    const cls = await page.evaluate(() =>
      PerformanceObserver.supportedEntryTypes.includes('layout-shift')
        ? Reflect.get(window, 'homeCLS')
        : null,
    )

    expect(cls).toBeLessThanOrEqual(0.1)

    await links.first().focus()
    await page.keyboard.press('Tab')
    await expect(links.nth(1)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/resume-examples$/)
  })
}
