import { expect, test, type Locator } from '../../support/playwright/test'
import { createExample } from '../../support/playwright/editor-example'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

async function settle(element: Locator) {
  await element.evaluate(async (node) => {
    await new Promise(requestAnimationFrame)
    await Promise.allSettled(node.getAnimations().map((item) => item.finished))
  })
}

async function drawerState(drawer: Locator) {
  return drawer.evaluate((popup) => {
    const content = popup.querySelector(':scope > [data-slot=drawer-content]')!
    const style = getComputedStyle(content)

    return {
      top: popup.getBoundingClientRect().top,
      inherited: Array.from(style)
        .filter((name) => /^--.*(translate|swipe|stack)/.test(name))
        .sort()
        .map((name) => [name, style.getPropertyValue(name)]),
    }
  })
}

test('编辑与管理栏目抽屉跟手回弹，连续位移不传给表单', async ({
  page,
  baseURL,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', '触摸序列使用 Chromium CDP')

  const cdp = await page.context().newCDPSession(page)
  const name = await createExample(page, baseURL)
  const drawers = page.locator('[data-slot=drawer-popup]')
  const manage = page.getByRole('button', { name: '管理栏目' })

  for (const index of [0, 1]) {
    if (index) await manage.tap()

    const drawer = drawers.nth(index)

    await expect(drawer).toBeVisible()
    await settle(drawer)

    await expect(page.locator('[data-slot=drawer-overlay]').last()).toHaveCSS(
      'backdrop-filter',
      'none',
    )

    const before = await drawerState(drawer)
    const y = before.top + 6
    const point = (delta: number) => ({ x: 195, y: y + delta })

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [point(0)],
    })

    for (const distance of [8, 18, 28, 40, 52, 62])
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [point(distance)],
      })

    await expect
      .poll(async () => (await drawerState(drawer)).top)
      .toBeGreaterThan(before.top + 10)

    const moved = await drawerState(drawer)

    expect(moved.inherited).toEqual(before.inherited)

    for (const distance of [54, 36, 18, 8, 0])
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [point(distance)],
      })

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })

    await expect
      .poll(async () => (await drawerState(drawer)).top)
      .toBeCloseTo(before.top, 0)
  }

  await page.keyboard.press('Escape')
  await expect(drawers).toHaveCount(1)
  await expect(name).toHaveValue('示例用户')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(drawers).toHaveCSS('transition-duration', '0s')
  await page.keyboard.press('Escape')
  await expect(drawers).toHaveCount(0)
})

test('取消下拖会回弹，拖过四分之一关闭，退出中重开不会丢失焦点', async ({
  page,
  baseURL,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', '使用 Chromium CDP 发送触摸中断')

  const cdp = await page.context().newCDPSession(page)
  const name = await createExample(page, baseURL)
  const drawer = page.locator('[data-slot=drawer-popup]')
  const trigger = page.getByRole('button', { name: /^(编辑简历|返回编辑)$/ })

  for (const type of ['touchCancel', 'touchEnd'] as const) {
    await settle(drawer)

    const top = (await drawerState(drawer)).top
    const point = (offset: number) => [{ x: 195, y: top + 6 + offset }]

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: point(0),
    })

    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: point(230),
    })

    await expect
      .poll(async () => (await drawerState(drawer)).top)
      .toBeGreaterThan(top + 200)

    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [] })

    if (type === 'touchCancel')
      await expect
        .poll(async () => (await drawerState(drawer)).top)
        .toBeCloseTo(top, 0)
  }

  await expect(drawer).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await trigger.tap()
  await expect(name).toHaveValue('示例用户')
  await settle(drawer)

  await name.focus()

  // 模拟退出动画结束前来自同一入口的第二次打开请求。
  await drawer.evaluate((panel) => {
    const button = document.querySelector<HTMLButtonElement>(
      'button[aria-controls="' + panel.id + '"]',
    )!

    const observer = new MutationObserver(() => {
      if (panel.getAttribute('data-state') === 'closed') {
        observer.disconnect()
        panel.setAttribute('data-reopened', 'true')
        button.click()
      }
    })

    observer.observe(panel, {
      attributes: true,
      attributeFilter: ['data-state'],
    })
  })

  await page.keyboard.press('Escape')
  await expect(drawer).toHaveAttribute('data-reopened', 'true')
  await expect(drawer).toHaveAttribute('data-state', 'open')
  await settle(drawer)
  await expect(name).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await cdp.detach()
})

test('手机连续切换排版只留下当前面板，返回编辑保留输入', async ({
  page,
  baseURL,
}) => {
  const name = await createExample(page, baseURL)

  const workspace = page
    .locator('[data-resume-check-workspace]:visible')
    .first()

  const tab = (mode: string) =>
    workspace.locator('[data-check-mode="' + mode + '"]')

  const size = workspace.getByRole('slider', { name: '字号' })

  await name.fill('测试姓名')
  await name.blur()
  await tab('layout').tap()
  await tab('checks').tap()
  await expect(workspace.locator('[data-resume-check-panel]')).toBeVisible()
  await expect(size).toHaveCount(0)

  for (let i = 0; i < 2; i++) {
    await tab('layout').tap()
    await expect(size).toBeVisible()
    await expect(workspace.getByRole('tabpanel')).toHaveCount(1)
    await tab('edit').tap()
    await expect(name).toBeVisible()
    await expect(name).toHaveValue('测试姓名')
    await expect(size).toHaveCount(0)
  }
})

test('编辑模式有选中指示和内容过渡，栏目图标跟随选择，减少动效不移动', async ({
  page,
  baseURL,
}) => {
  const name = await createExample(page, baseURL)

  const workspace = page
    .locator('[data-resume-check-workspace]:visible')
    .first()

  const indicator = workspace.locator(
    '[data-slot=tabs-list][aria-label="编辑模式"] [data-slot=tabs-indicator]',
  )

  const sections = workspace.getByRole('combobox', { name: '切换栏目' })

  const chevron = workspace.locator(
    '[aria-label="切换栏目"] [data-slot=select-chevron]',
  )

  await expect(indicator).toHaveCount(1)
  await expect(sections.locator('.lucide-user-round')).toHaveCount(1)
  await sections.tap()
  await expect(chevron).toHaveCSS('transform', /matrix/)
  await expect(page.getByRole('listbox')).toBeVisible()

  const menu = page.locator('[data-slot=select-content]:visible')

  await expect(menu).toHaveCSS('animation-name', 'enter')
  await page.keyboard.press('Escape')
  await expect(sections).toBeFocused()
  await expect(menu).toHaveCount(0)
  await sections.press('Enter')
  await page.getByRole('option', { name: '教育背景' }).tap()
  await expect(sections).toContainText('教育背景')
  await expect(sections.locator('.lucide-graduation-cap')).toHaveCount(1)
  await expect(chevron).toHaveCSS('transform', 'none')
  await sections.press('Enter')
  await page.getByRole('option', { name: '基本信息' }).click()
  await expect(name).toBeVisible()

  const start = (await indicator.boundingBox())!.x

  await workspace.getByRole('tab', { name: '排版' }).tap()
  await expect(workspace.getByRole('slider', { name: '字号' })).toBeVisible()

  await expect
    .poll(async () => (await indicator.last().boundingBox())?.x)
    .toBeGreaterThan(start + 10)

  const selected = workspace.getByRole('tabpanel')

  await expect(selected).toHaveCount(1)
  await expect(selected).toHaveCSS('transition-property', /opacity/)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await workspace.getByRole('tab', { name: '编辑' }).tap()
  await expect(name).toBeVisible()
  await expect(selected).toHaveCSS('transition-duration', '0s')
  await expect(chevron).toHaveCSS('transition-duration', '0s')
})

test('窄屏深色模式展开个人信息，字段下拉图标、退出和回焦正常', async ({
  page,
  baseURL,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 320, height: 740 })
  await createExample(page, baseURL)

  const details = page.getByRole('button', { name: '更多个人信息' })

  await expect(details.locator('.lucide-contact-round')).toHaveCount(1)
  await details.tap()

  const gender = page.getByRole('combobox', { name: /性别/ })

  await expect(
    gender.locator('[data-slot=select-leading-icon] svg'),
  ).toHaveCount(1)

  await gender.tap()
  await expect(page.getByRole('listbox')).toBeVisible()

  await expect(
    page.locator('[role=combobox][data-state=open] [data-slot=select-chevron]'),
  ).toHaveCSS('transform', /matrix/)

  await page.keyboard.press('Escape')
  await expect(gender).toBeFocused()

  await expect(gender.locator('[data-slot=select-chevron]')).toHaveCSS(
    'transform',
    'none',
  )

  await expect(page.getByRole('textbox', { name: /姓名/ })).toHaveValue(
    '示例用户',
  )
})
