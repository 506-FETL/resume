import { expect, test } from '../../support/playwright/test'
import { setupNetwork } from '../../support/playwright/network'
import { signIn } from '../../support/playwright/auth'

for (const width of [1280, 320]) {
  test('账户菜单与更新日志 ' + width, async ({ page, baseURL }) => {
    await setupNetwork(page, baseURL)
    await signIn(page)
    await page.setViewportSize({ width, height: 800 })
    await page.emulateMedia({ reducedMotion: 'reduce' })

    await page.route('**/rpc/get_ai_quota', (r) =>
      r.fulfill({
        json: {
          plan: 'free',
          daily_limit: 20,
          used_today: 3,
          remaining: 17,
          unlimited: false,
          reset_at: new Date(Date.now() + 86400000).toISOString(),
        },
      }),
    )

    await page.goto('/changelog')

    const winter = page.getByRole('heading', {
      name: 'AI 助手的冬日动画与简历字体加载',
    })

    await expect(page.getByText('1.0.1', { exact: true })).toBeVisible()
    await expect(page.getByText(/雪花按钮/)).toBeVisible()

    await expect(
      page.getByRole('heading', { name: '一站式简历制作与求职管理' }),
    ).toBeVisible()

    await expect(winter).toBeVisible()
    await expect(page.getByText('1.0', { exact: true }).first()).toBeVisible()

    const release = page.locator('.release-one')

    await expect(
      release.getByRole('heading', { name: 'GResume 1.0' }),
    ).toBeVisible()

    await expect(
      release.getByRole('link', { name: '进入工作台' }),
    ).toHaveAttribute('href', '/workspace')

    const lists = release.getByRole('list')

    await expect(lists).toHaveCount(4)

    for (const list of await lists.all()) {
      await expect(list).toHaveCSS('list-style-type', 'disc')
      await expect(list.getByRole('listitem')).toHaveCount(3)
    }

    expect(
      await release.evaluate((node) => node.scrollWidth <= node.clientWidth),
    ).toBe(true)

    const previous = page.getByRole('heading', { name: '模板库扩充到 62 套' })

    await expect(previous).toBeAttached()

    expect((await winter.boundingBox())?.x).toBe(
      (await previous.boundingBox())?.x,
    )

    if (width < 768)
      await page.locator('[data-slot="sidebar-trigger"]').first().click()

    const trigger = page
      .locator('[data-sidebar="menu-button"][aria-haspopup="menu"]')
      .last()

    await trigger.click()

    const menu = page.getByRole('menu')

    await expect(menu.getByText('剩余 17/20')).toBeVisible()

    await expect(menu.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '85',
    )

    await expect(
      menu.locator('[data-slot="dropdown-menu-separator"]'),
    ).toHaveCount(1)

    await expect(menu.getByRole('group').getByRole('menuitem')).toHaveText([
      '账户设置',
      /^更新日志/,
      '登出',
    ])

    await expect(menu.getByText('免费版')).toBeVisible()

    await expect(menu.getByRole('progressbar')).toHaveCSS(
      'mask-image',
      /repeating-linear-gradient/,
    )

    await expect(menu.getByRole('progressbar')).toHaveCSS('height', '16px')

    await expect(menu.locator('[data-slot=progress-indicator]')).toHaveCSS(
      'transition-property',
      'none',
    )

    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await trigger.press('Enter')
    await expect(menu.getByText('账户设置')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(menu.getByText('更新日志')).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(menu.getByText('登出')).toBeFocused()
  })
}

test('等待额度时扫过刻度，读到数据后填到真实余量', async ({
  page,
  baseURL,
}) => {
  await setupNetwork(page, baseURL)
  await signIn(page)
  await page.emulateMedia({ reducedMotion: 'no-preference' })

  let finish!: () => void

  const pending = new Promise<void>((resolve) => {
    finish = resolve
  })

  await page.route('**/rpc/get_ai_quota', async (r) => {
    await pending

    await r.fulfill({
      json: {
        plan: 'free',
        remaining: 15,
        used_today: 5,
        daily_limit: 20,
        unlimited: false,
        reset_at: new Date(Date.now() + 86400000).toISOString(),
      },
    })
  })

  await page.goto('/changelog')

  await page
    .locator('[data-sidebar="menu-button"][aria-haspopup="menu"]')
    .last()
    .click()

  const menu = page.getByRole('menu')
  const skeleton = menu.locator('.quota-loading')

  await expect(skeleton).toBeVisible()
  await expect(menu.getByRole('progressbar')).toHaveCount(0)

  await expect
    .poll(() =>
      skeleton.evaluate(
        (node) => getComputedStyle(node, '::after').animationName,
      ),
    )
    .toBe('quota-sweep')

  await page.evaluate(() => {
    document.addEventListener('transitionrun', (event) => {
      if (
        event.target instanceof Element &&
        event.target.matches('.quota-fill > [data-slot="progress-indicator"]')
      ) {
        document.body.dataset.quotaTransition = event.propertyName
      }
    })
  })

  finish()

  const bar = menu.getByRole('progressbar')

  await expect(bar).toHaveAttribute('aria-valuenow', '75')

  await expect(page.locator('body')).toHaveAttribute(
    'data-quota-transition',
    'transform',
  )

  await expect
    .poll(() =>
      bar.evaluate((node) => {
        const track = node.getBoundingClientRect()
        const end = node.firstElementChild!.getBoundingClientRect().right

        return Math.round(((end - track.left) / track.width) * 100)
      }),
    )
    .toBe(75)
})

test('更新日志首屏之后可读到最早一期，返回时恢复阅读位置', async ({
  page,
  baseURL,
}) => {
  await setupNetwork(page, baseURL)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/changelog')

  const oldest = page.getByRole('heading', { name: '第一版简历编辑器上线' })

  await oldest.scrollIntoViewIfNeeded()
  await expect(oldest).toBeInViewport()

  const viewport = page.locator('[data-route-viewport]').first()
  const top = await viewport.evaluate((el) => el.scrollTop)

  expect(top).toBeGreaterThan(1000)
  await page.getByRole('link', { name: '工作台', exact: true }).first().click()
  await expect(page).toHaveURL(/\/workspace$/)
  await page.goBack()
  await expect(oldest).toBeInViewport()

  await expect
    .poll(() => viewport.evaluate((el) => el.scrollTop))
    .toBeCloseTo(top, 0)
})
