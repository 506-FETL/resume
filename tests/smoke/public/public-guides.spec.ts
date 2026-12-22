import { expect, test } from '@playwright/test'

for (const width of [390, 1440]) {
  test('模板目录先看实图，按版式浏览 ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/resume-templates')
    await expect(page.locator('.papers img').first()).toBeInViewport()

    await expect(
      page.locator('.caption h3').nth(width === 390 ? 1 : 2),
    ).toBeInViewport({ ratio: 1 })

    await page.getByText('时间轴', { exact: true }).first().click()
    await expect(page.locator('.papers a:visible')).toHaveCount(3)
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

  await expect(page.locator('.archive, .directory-head > svg')).toHaveCount(0)

  await expect(page.locator('.sample-preview del:visible')).toHaveText(
    '负责盘点页面开发，优化弱网环境下的操作体验。',
  )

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

  await expect(page.locator('.sample-preview mark:visible')).toHaveText(
    '为平台交易号加上唯一约束',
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
    await expect(page.locator('main h1')).toBeInViewport()
    await expect(page.locator('main .cover')).toHaveCount(0)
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

for (const width of [320, 390, 768, 1440]) {
  test(
    '写作指南可翻到各章，AI 优化有独立的改稿入口 ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 820 })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/resume-writing')

      const chapters = page.getByRole('navigation', { name: '写作指南目录' })
      const links = chapters.getByRole('link')

      await expect(links).toHaveCount(10)
      await expect(chapters).toBeInViewport()

      await expect(page.locator('.chapter h2')).toHaveText([
        '经历怎么选',
        '项目与技能',
        '投递前后',
      ])

      const example = links.filter({ hasText: '客服月报' })

      await example.focus()

      if (width > 760) {
        const preview = page.locator('.flyleaf')

        await expect(preview).toContainText('36 张工单')

        await expect(preview.getByRole('link')).toHaveAttribute(
          'href',
          '/resume-writing/metrics',
        )

        await links.last().hover()

        await expect(preview.getByRole('link')).toHaveAttribute(
          'href',
          '/resume-writing/applications',
        )
      }

      await example.press('Enter')
      await expect(page).toHaveURL(/\/resume-writing\/metrics$/)
      await page.goto('/ai-resume-optimization')

      await expect(
        page.getByRole('link', { name: '开始优化' }),
      ).toHaveAttribute('href', '/optimize')

      await expect(page.getByText('断网后呢？')).toBeInViewport()

      const back = page.getByRole('button', { name: '上一步' })

      const next = page.getByRole('button', { name: '再问一句' })

      await expect(back).toBeDisabled()
      await expect(next).toHaveText('')
      await expect(next).toHaveCSS('width', '44px')
      await expect(next).toHaveCSS('height', '44px')
      await expect(next).toHaveCSS('border-radius', '50%')

      if (width === 390) await expect(next).toBeInViewport({ ratio: 1 })

      const sketches = await page
        .locator('.turn h3 svg')
        .evaluateAll((items) => items.map((item) => item.innerHTML))

      expect(new Set(sketches).size).toBe(3)
      await next.click()

      await expect(
        page.getByText('服务器确认收到', { exact: false }),
      ).toBeVisible()

      await page.getByRole('button', { name: '看改稿' }).press('Enter')

      await expect(page.locator('.workpad mark')).toHaveText(
        '将盘点记录暂存到 IndexedDB',
      )

      await expect(
        page.getByRole('link', { name: '看完整简历' }),
      ).toHaveAttribute('href', '/resume-examples/frontend-developer')

      await back.click()
      await expect(page.getByRole('button', { name: '看改稿' })).toBeVisible()
      await page.getByRole('button', { name: '看改稿' }).click()
      await page.getByRole('button', { name: '从头看' }).click()
      await expect(back).toBeDisabled()
      await expect(page.getByText('断网后呢？')).toBeVisible()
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
    ['/resume-templates', 'main h1, main .swash'],
    ['/resume-examples', 'main h1, main .swash'],
    ['/resume-writing', '.journal h1, .journal .swash'],
    ['/ai-resume-optimization', 'main h1, main .swash, .question'],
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

test('增强脚本请求失败时仍能读完整问答和打开十篇指南', async ({ page }) => {
  await page.route('**/*.js', (route) => route.abort())
  await page.goto('/ai-resume-optimization')
  await expect(page.getByText('仓库里没信号', { exact: false })).toBeVisible()
  await expect(page.getByText('服务器确认收到', { exact: false })).toBeVisible()

  await expect(
    page.getByText('恢复联网后沿用原编号重试', { exact: false }),
  ).toBeVisible()

  await expect(page.locator('main button:visible')).toHaveCount(0)
  await page.goto('/resume-writing')
  await expect(page.locator('.chapter a:visible')).toHaveCount(10)
  await page.locator('.chapter a').last().click()
  await expect(page).toHaveURL(/\/resume-writing\/applications$/)
})

test('范例目录在脚本就绪前后保持同一列宽和分组位置', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })

  let release!: () => void

  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route('**/*.js', async (route) => {
    await gate
    await route.continue()
  })

  const group = page.locator('.job-group').nth(1)

  const position = () =>
    group.evaluate((node) => {
      const { width, y } = node.getBoundingClientRect()

      return [width, y]
    })

  let before

  try {
    await page.goto('/resume-examples', { waitUntil: 'commit' })
    await expect(page.locator('.sample-preview template')).toBeAttached()
    await expect(page.locator('.directory')).toHaveCSS('display', 'grid')

    // WebKit 的 fonts.ready 等待脚本执行完，拦住脚本时只等目录用到的字形。
    await page.evaluate(async () => {
      await Promise.all([
        document.fonts.load('18px Guide-latin', '6'),
        document.fonts.load('700 40px Guide-cjk', '简历范例'),
      ])
    })

    before = await position()
  } finally {
    release()
  }

  await expect(page.getByRole('searchbox')).toBeVisible()
  await expect(page.locator('.sample-preview article:visible')).toHaveCount(1)
  expect(await position()).toEqual(before)
})
