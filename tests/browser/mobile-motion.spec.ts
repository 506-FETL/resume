import { expect, test, type Locator } from '@playwright/test'
import { createExample } from './editor-example'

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
