import { expect, test, type Page } from '@playwright/test'
import { setupNetwork } from '../../support/playwright/network'

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)
  await page.emulateMedia({ reducedMotion: 'reduce' })
})

function openingLayout(page: Page) {
  return page
    .locator('main h1, main h2, main button[data-create-entry]')
    .evaluateAll((nodes) =>
      nodes.map((node) => {
        const { x, y, width, height } = node.getBoundingClientRect()

        return [
          node.textContent?.trim(),
          ...[x, y, width, height].map(Math.round),
        ]
      }),
    )
}

const pages = [
  { path: '/workspace', title: '写第一份简历' },
  { path: '/resume', title: '开始写第一份简历' },
] as const

async function openBeforeRenderer(
  page: Page,
  { path, title }: (typeof pages)[number],
  action: 'tap' | 'escape' | 'focus',
) {
  let release!: () => void

  const waiting = new Promise<void>((resolve) => {
    release = resolve
  })

  let blocked = false

  // 渲染器先到会启动骨架回退计时。这里固定测试首屏先到的路径。
  await page.route('**/assets/client-*.js', async (route) => {
    blocked = true
    await waiting
    await route.continue()
  })

  const trigger = page.getByRole('button', { name: '导入旧简历', exact: true })
  const create = page.getByRole('button', { name: '创建简历', exact: true })
  const dialog = page.getByRole('dialog')
  let before

  try {
    await page.goto(path, { waitUntil: 'domcontentloaded' })
    await expect.poll(() => blocked).toBe(true)

    await expect(
      page.getByRole('heading', { name: title, exact: true }),
    ).toBeVisible()

    // WebKit 在渲染器被拦住时可能暂停动画帧。确认中心点可命中后直接发出真实输入。
    await expect
      .poll(() =>
        trigger.evaluate((button) => {
          const box = button.getBoundingClientRect()

          const hit = document.elementFromPoint(
            box.left + box.width / 2,
            box.top + box.height / 2,
          )

          return !button.matches(':disabled') && button.contains(hit)
        }),
      )
      .toBe(true)

    before = await openingLayout(page)

    const { x, y } = await trigger.evaluate((button) => {
      const rect = button.getBoundingClientRect()

      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    })

    if (action === 'tap') await page.touchscreen.tap(x, y)
    else await page.mouse.click(x, y)

    await expect(trigger).toHaveAttribute('aria-busy', 'true')
    await expect(dialog).toHaveCount(0)

    if (action === 'escape') await page.keyboard.press('Escape')
    if (action === 'focus') await create.focus()
    if (action !== 'tap')
      await expect(trigger).not.toHaveAttribute('aria-busy', 'true')
  } finally {
    release()
  }

  if (action === 'tap') {
    await expect(dialog).toHaveCount(1)

    await expect(
      dialog.getByRole('button', { name: '粘贴文字', exact: true }),
    ).toBeVisible()

    await page.keyboard.press('Escape')
  }

  await expect(page.getByRole('button', { name: '切换导航栏' })).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect(dialog).toHaveCount(0)
  await expect(action === 'focus' ? create : trigger).toBeFocused()
  expect(await openingLayout(page)).toEqual(before)
}

test.describe('访客手机首屏', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  for (const entry of pages) {
    test(
      entry.path + ' 首次点按只打开一次导入，关闭后回焦且布局不变',
      async ({ page }) => {
        await openBeforeRenderer(page, entry, 'tap')
      },
    )
  }
})

test('工作台首屏按 Escape 取消导入，接管后保留原焦点', async ({ page }) => {
  await openBeforeRenderer(page, pages[0], 'escape')
})

test('简历库首屏移焦后取消导入，接管后保留新焦点', async ({ page }) => {
  await openBeforeRenderer(page, pages[1], 'focus')
})

test('本地已有简历时，直达工作台与简历库均不闪现空态', async ({ page }) => {
  await page.goto('/resume', { waitUntil: 'networkidle' })

  await expect(
    page.getByRole('heading', { name: '开始写第一份简历' }),
  ).toBeVisible()

  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('offline-resumes')

      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })

    const tx = db.transaction('resumes', 'readwrite')
    const at = new Date().toISOString()

    tx.objectStore('resumes').put({
      resume_id: 'local-first-resume',
      display_name: '本地已有简历',
      created_at: at,
      updated_at: at,
      type: 'default',
      data: {},
    })

    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error)
    })

    db.close()
  })

  // 只观察已挂载的正文，避免把模板中的惰性内容算作闪现。
  await page.addInitScript(() => {
    const watch = new MutationObserver(() => {
      if (!document.querySelector('main button[data-create-entry="import"]'))
        return

      performance.mark('unexpected-empty')
      watch.disconnect()
    })

    watch.observe(document, { childList: true, subtree: true })
  })

  for (const { path } of pages) {
    await page.goto(path, { waitUntil: 'domcontentloaded' })

    await expect(
      page.getByText('本地已有简历', { exact: true }).first(),
    ).toBeVisible()

    expect(
      await page.evaluate(
        () => performance.getEntriesByName('unexpected-empty').length,
      ),
    ).toBe(0)
  }
})

test('简历库样式慢到时仍可取消导入，接管后复用同一份样式', async ({ page }) => {
  await page.route('**/assets/workspace-app-*.css', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 65))
    await route.continue()
  })

  await openBeforeRenderer(page, pages[1], 'focus')
  await expect(page.locator('#opening-style')).toHaveCount(0)

  await expect(
    page.locator('link[rel="stylesheet"][href*="/workspace-app-"]'),
  ).toHaveCount(1)
})

test('简历库样式预载失败后，正式页面能重新加载样式并打开导入', async ({
  page,
}) => {
  await page.route('**/assets/workspace-app-*.css', (route) => route.abort(), {
    times: 1,
  })

  await page.goto('/resume')
  await expect(page.getByRole('button', { name: '切换导航栏' })).toBeVisible()
  await expect(page.locator('#opening-style')).toHaveCount(0)

  await expect(
    page.locator('link[rel="stylesheet"][href*="/workspace-app-"]'),
  ).toHaveCount(1)

  await page.getByRole('button', { name: '导入旧简历', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(1)
})

for (const action of ['鼠标', '空格', '拖出按钮'] as const) {
  test('创建简历在渲染器就绪时仍按住' + action, async ({ page }) => {
    let release!: () => void

    const wait = new Promise<void>((resolve) => {
      release = resolve
    })

    let blocked = false

    await page.route('**/assets/client-*.js', async (route) => {
      blocked = true
      await wait
      await route.continue()
    })

    const trigger = page.getByRole('button', { name: '创建简历', exact: true })
    const dialog = page.getByRole('dialog')

    try {
      await page.goto('/resume', { waitUntil: 'domcontentloaded' })
      await expect.poll(() => blocked).toBe(true)
      await expect(trigger).toBeVisible()
      await trigger.focus()

      if (action === '空格') await page.keyboard.down('Space')
      else {
        const { x, y } = await trigger.evaluate((button) => {
          const rect = button.getBoundingClientRect()

          return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
        })

        await page.mouse.move(x, y)
        await page.mouse.down()
      }
    } finally {
      release()
    }

    await page.waitForLoadState('networkidle')
    await expect(dialog).toHaveCount(0)

    if (action === '空格') await page.keyboard.up('Space')
    else {
      if (action === '拖出按钮') await page.mouse.move(1, 1)

      await page.mouse.up()
    }

    if (action !== '拖出按钮') {
      await expect(dialog).toHaveCount(1)
      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
    }

    await expect(
      page.getByRole('button', { name: '切换导航栏' }),
    ).toBeAttached()

    await expect(dialog).toHaveCount(0)
  })
}
