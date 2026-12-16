import { expect, test } from '@playwright/test'

for (const width of [390, 1440]) {
  test('模板目录先看实图，按版式浏览 ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/resume-templates')
    await expect(page.locator('.papers img').first()).toBeInViewport()
    await page.getByText('双栏', { exact: true }).first().click()
    await expect(page.locator('.papers a:visible')).toHaveCount(2)
    await page.getByText('全部', { exact: true }).first().click()
    await expect(page.locator('.papers a:visible')).toHaveCount(10)
    await page.locator('.papers a').first().click()

    await expect(page.locator('.mast [aria-current="true"]')).toHaveText(
      '简历模板',
    )
  })
}

test('按技能搜索范例、清除、用键盘预览、进入批注', async ({ page }) => {
  await page.goto('/resume-examples')

  const search = page.getByRole('searchbox')

  await search.fill('Room')
  await expect(page.locator('.job-group .jobs a:visible')).toHaveCount(1)
  await expect(page.locator('.sample-preview')).toContainText('Android')
  await search.fill('不存在的岗位')
  await expect(page.getByText('没有找到相关范例')).toBeVisible()
  await page.getByRole('button', { name: '清空搜索' }).click()
  await expect(search).toBeFocused()
  await expect(page.locator('.job-group .jobs a:visible')).toHaveCount(23)

  const java = page.locator('.jobs a[href$="/java-developer"]')

  await search.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(java).toBeFocused()

  await expect(page.locator('.sample-preview')).toContainText(
    '商户收款系统 · 支付回调',
  )

  await page.keyboard.press('Enter')
  await expect(page.locator('.revision')).toContainText('平台交易号')
  await expect(page.locator('.revision')).toContainText('处理重复回调')

  await expect(page.locator('.mast [aria-current="true"]')).toHaveText(
    '简历范例',
  )
})

test('减少动效时仍能查找和比较，脚本请求失败后保留岗位目录', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/*.js', (route) => route.abort())
  await page.goto('/resume-examples')
  await expect(page.locator('.jobs a:visible')).toHaveCount(23)
  await expect(page.getByRole('searchbox')).toHaveCount(0)
  await page.locator('.jobs a').first().hover()
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
  await page.goto('/resume-writing/metrics')
  await expect(page.locator('table')).toContainText('54')
  await expect(page.locator('main nav a[href^="#"]').first()).toBeVisible()
})

test('模板、范例和指南首屏只留选择入口，手机目录可跳到正文', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })

  for (const path of [
    '/resume-templates',
    '/resume-examples',
    '/resume-writing',
    '/ai-resume-optimization',
  ]) {
    await page.goto(path)
    await expect(page.locator('.cover > div:first-child > p')).toHaveCount(0)
  }

  await page.goto('/resume-writing/metrics')
  await page.locator('.contents summary').click()
  await page.locator('details a[href="#part-1"]').click()
  await expect(page.locator('#part-1 h2')).toBeInViewport()
})

test('批注能定位到简历里对应的原文，不重复展示整段', async ({ page }) => {
  await page.goto('/resume-examples/ml-engineer')

  const quote = page.locator('.revision .extract')

  await expect(quote).toHaveText(
    await page.locator('.project a[href="#notes"] mark').innerText(),
  )

  await quote.click()
  await expect(page.locator('#project:target')).toBeInViewport()
  await page.locator('#evidence a').click()
  await expect(page.locator('#interview:target')).toBeInViewport()
  await page.locator('#interview .extract').click()
  await expect(page.locator('#evidence:target')).toBeInViewport()
})

for (const width of [320, 768, 1440]) {
  test(
    '写作指南可翻到各章，AI 优化有独立的改稿入口 ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 820 })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/resume-writing')

      const chapters = page.getByRole('navigation', { name: '文章分类' })
      const links = chapters.getByRole('link')

      await expect(links).toHaveText(
        await page.locator('.chapter h2').allTextContents(),
      )

      await expect(page.locator('.draft-note')).toHaveCount(0)
      await expect(chapters).toBeInViewport()

      for (const link of await links.all()) {
        await link.press('Enter')

        await expect(page.locator('.chapter:target h2')).toHaveText(
          await link.innerText(),
        )

        await expect(page.locator('.chapter:target h2')).toBeInViewport()
      }

      await page.goto('/ai-resume-optimization')

      const cover = page.locator('.optimize')

      await expect(
        cover.getByRole('link', { name: '开始优化' }),
      ).toHaveAttribute('href', '/optimize')

      await expect(cover.locator('.draft-note strong')).toBeInViewport()
      await expect(page.locator('.tool-pair a')).toHaveCount(2)
      expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
    },
  )
}

test('手绘插图的每个字都使用站内字体', async ({ page, browserName }) => {
  test.skip(
    browserName !== 'chromium',
    '实际字形来源通过 Chromium 的 CSS 域检查',
  )

  const session = await page.context().newCDPSession(page)

  await session.send('DOM.enable')
  await session.send('CSS.enable')

  for (const [path, selector] of [
    ['/resume-examples', '.archive text'],
    ['/resume-writing', '.journal h1, .journal .swash'],
    ['/ai-resume-optimization', '.draft-note :is(b,del,strong)'],
  ]) {
    await page.goto(path)
    await page.evaluate(() => document.fonts.ready)

    const { root } = await session.send('DOM.getDocument', { depth: 0 })

    const { nodeIds } = await session.send('DOM.querySelectorAll', {
      nodeId: root.nodeId,
      selector,
    })

    expect(nodeIds.length).toBeGreaterThan(0)

    for (const nodeId of nodeIds) {
      const { fonts } = await session.send('CSS.getPlatformFontsForNode', {
        nodeId,
      })

      expect(fonts.length).toBeGreaterThan(0)

      expect
        .soft(
          fonts.filter((font) => !font.isCustomFont),
          path,
        )
        .toEqual([])
    }
  }
})

test('手写标志加载前后，桌面导航保持原位', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })

  let release!: () => void

  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route('**/*.woff2', async (route) => {
    await gate
    await route.continue()
  })

  const position = () =>
    page.locator('.mast nav').evaluate((nav) => nav.getBoundingClientRect().x)

  try {
    await page.goto('/resume-examples', { waitUntil: 'domcontentloaded' })

    const before = await position()

    release()
    await page.evaluate(() => document.fonts.ready)
    expect(await position()).toBeCloseTo(before, 0)
  } finally {
    release()
  }
})
