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
  test('首页慢脚本接管不移动封面 ' + width, async ({ page, browserName }) => {
    await page.setViewportSize({ width, height: 844 })

    await page.emulateMedia({
      reducedMotion: reduced ? 'reduce' : 'no-preference',
    })

    await page.addInitScript(() => {
      if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift'))
        return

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
    const paper = drawing.locator('[data-camera="paper"]')
    const captions = page.locator('.story-captions')
    const links = page.locator('header nav a')

    let initialNav: Awaited<ReturnType<typeof links.boundingBox>>

    try {
      await page.goto('/', { waitUntil: 'commit' })
      await expect(page.locator('h1')).toBeVisible()
      await expect(paper).toHaveCSS('display', 'none')
      await expect(captions).toHaveCSS('display', 'none')

      const workspace = page.locator('.home-nav-entry')

      await expect(workspace).toHaveAttribute('href', '/workspace')

      expect(
        await workspace.evaluate((link) => {
          const { left, top, width, height } = link.getBoundingClientRect()

          return link.contains(
            document.elementFromPoint(left + width / 2, top + height / 2),
          )
        }),
      ).toBe(true)

      await page.evaluate(async () => {
        // WebKit 等脚本执行完才会完成 fonts.ready。这里只等封面实际使用的字形。
        await Promise.all([
          document.fonts.load('16px "GResume Sketch CJK"', '简历'),
          document.fonts.load('16px "GResume Sketch Latin"', 'AI'),
        ])

        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        )
      })

      initialNav = await page.locator('header nav').boundingBox()
      await expect(still).toBeVisible()
      await expect(drawing).toBeHidden()

      await expect(links).toHaveText([
        '简历模板',
        '简历范例',
        '写作指南',
        'AI 简历优化',
      ])

      await expect(links.nth(2)).toHaveAttribute('href', '/resume-writing')

      const rows = await links.evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().top),
      )

      expect(new Set(rows).size).toBe(1)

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
    await expect(drawing).not.toHaveAttribute('viewBox', '0 0 640 450')
    await expect(paper).not.toHaveCSS('display', 'none')
    await expect(captions).not.toHaveCSS('display', 'none')

    const front = page.locator('[data-cover-front]')

    if (browserName === 'webkit') {
      // WebKit 对嵌套 SVG 的 g 返回 0 交叉比例，直接核对实际绘制区域。
      await expect(front).toBeVisible()

      await expect
        .poll(() =>
          front.evaluate((element) => {
            const { left, top, right, bottom, width, height } =
              element.getBoundingClientRect()

            return (
              width > 0 &&
              height > 0 &&
              left >= 0 &&
              top >= 0 &&
              right <= window.innerWidth &&
              bottom <= window.innerHeight
            )
          }),
        )
        .toBe(true)
    } else await expect(front).toBeInViewport()

    const cls = await page.evaluate(() =>
      PerformanceObserver.supportedEntryTypes.includes('layout-shift')
        ? Reflect.get(window, 'homeCLS')
        : null,
    )

    if (cls !== null) expect(cls).toBeLessThanOrEqual(0.1)

    expect(await page.locator('header nav').boundingBox()).toEqual(initialNav)

    await links.first().focus()
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab')
    await expect(links.nth(1)).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/resume-examples$/)
  })
}

test('切换岗位后滚到历史版本，返回首页保留章节与岗位', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/', { waitUntil: 'networkidle' })

  const frontend = page.getByRole('tab', { name: '前端开发' })
  const guide = page.locator('#guide')

  await frontend.click()
  await expect(frontend).toHaveAttribute('aria-selected', 'true')

  await page.locator('#history').evaluate((anchor) => {
    anchor.scrollIntoView({ behavior: 'instant' })
  })

  await expect(guide).toHaveAttribute('data-step', 'history')
  await page.goto('/resume-examples')
  await page.goBack()
  await expect(guide).toHaveAttribute('data-step', 'history')

  await expect(page.locator('#guide > ol')).toHaveAttribute(
    'aria-label',
    /前端开发版/,
  )
})

test('窄屏中文字体晚到时，检查入口和工作台保持同行', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })

  let release!: () => void

  const pending = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route('**/*sketch-cjk*.woff2', async (route) => {
    await pending
    await route.continue()
  })

  const actions = page.locator('.home-intro .home-actions')
  const height = () => actions.evaluate((el) => el.clientHeight)

  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' })

    await page.evaluate(async () => {
      await document.fonts.load('16px "GResume Sketch Latin"')
    })

    expect(await height()).toBeLessThan(60)
  } finally {
    release()
  }

  await page.evaluate(() => document.fonts.ready)
  expect(await height()).toBeLessThan(60)
})

test('横屏和平板首屏完整展示标题、工作台和简历检查入口', async ({ page }) => {
  for (const [width, height] of [
    [520, 320],
    [568, 320],
    [844, 390],
    [701, 960],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    await page.goto('/', { waitUntil: 'networkidle' })

    for (const entry of await page.locator('h1, .home-intro a').all()) {
      await expect(entry, String(width)).toBeInViewport({ ratio: 1 })
    }

    const clear = await page.evaluate(() => {
      const bounds = (selector: string) =>
        document.querySelector(selector)!.getBoundingClientRect()

      const title = bounds('h1')
      const clip = bounds('.cover-paperclip')

      return (
        title.bottom <= bounds('.cover-lead').top &&
        (!clip.width || title.right < clip.left)
      )
    })

    expect(clear, String(width)).toBe(true)
  }
})
