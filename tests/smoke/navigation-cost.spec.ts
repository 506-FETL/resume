import { expect, test } from '@playwright/test'

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
})

test.beforeEach(async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })

  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())

    if (url.pathname.endsWith('/get_app_github_stars'))
      return route.fulfill({ json: null })

    return url.origin === baseURL ? route.continue() : route.abort()
  })
})

for (const path of ['/workspace', '/resume', '/login', '/assistant']) {
  test('首次打开手机导航的脚本数 ' + path, async ({ page }) => {
    await page.goto(path, { waitUntil: 'networkidle' })

    const trigger = page.getByRole('button', { name: '切换导航栏' })
    const scripts: string[] = []

    page.on('request', (request) => {
      const path = new URL(request.url()).pathname

      if (path.endsWith('.js')) scripts.push(path)
    })

    await trigger.tap()

    const nav = page.getByRole('dialog', { name: '主导航' })

    await expect(nav.getByRole('button', { name: /未登录/ })).toBeVisible()
    await page.waitForLoadState('networkidle')

    expect(scripts, scripts.join(' ')).toHaveLength(new Set(scripts).size)
    expect(scripts.length, scripts.join(' ')).toBeLessThanOrEqual(6)

    await nav.getByRole('button', { name: /未登录/ }).tap()
    await expect(page.getByRole('menuitem', { name: '账户设置' })).toBeVisible()
    expect(scripts.length).toBeLessThanOrEqual(6)
  })
}

test('同一账户回到空简历库不重建搜索和筛选，也不重复请求插画', async ({
  page,
}) => {
  await page.goto('/resume')

  const library = page.getByRole('region', { name: '创建第一份简历' })

  await expect(library).toHaveAttribute('aria-busy', 'false')

  const go = async (name: string) => {
    await page.getByRole('button', { name: '切换导航栏' }).tap()

    await page
      .getByRole('dialog', { name: '主导航' })
      .getByRole('link', { name, exact: true })
      .tap()

    await expect(page.getByRole('dialog', { name: '主导航' })).toBeHidden()
  }

  await go('工作台')
  await expect(page.getByText('写第一份简历', { exact: true })).toBeVisible()

  await page.evaluate(() => {
    performance.mark('before-return')

    new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue

          const controls = '[role="tablist"],input[type="search"]'

          if (node.matches(controls) || node.querySelector(controls))
            performance.mark('temporary-controls')
        }
    }).observe(document.body, { childList: true, subtree: true })
  })

  await go('我的简历')
  await expect(library).toHaveAttribute('aria-busy', 'false')
  await expect(library.getByText('开始写第一份简历')).toBeVisible()

  const cost = await page.evaluate(() => {
    const start = performance.getEntriesByName('before-return')[0].startTime

    return {
      controls: performance.getEntriesByName('temporary-controls').length,
      illustrations: performance
        .getEntriesByType('resource')
        .filter((r) => r.startTime > start && r.name.includes('stationery-'))
        .length,
    }
  })

  expect(cost).toEqual({ controls: 0, illustrations: 0 })
})

test('创建简历退出后释放测量对象，重开仍能操作和回焦', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })

  await page.addInitScript(() => {
    const observing = new Map<ResizeObserver, Set<Element>>()

    window.ResizeObserver = class extends ResizeObserver {
      observe(element: Element, options?: ResizeObserverOptions) {
        if (element.closest('[role="dialog"]')) {
          const items = observing.get(this) ?? new Set<Element>()

          items.add(element)
          observing.set(this, items)
        }

        super.observe(element, options)
      }

      unobserve(element: Element) {
        observing.get(this)?.delete(element)
        super.unobserve(element)
      }

      disconnect() {
        observing.delete(this)
        super.disconnect()
      }
    }

    Object.defineProperty(window, 'measuredDialogNodes', {
      get: () =>
        [...observing.values()].reduce((sum, items) => sum + items.size, 0),
    })
  })

  await page.goto('/resume')

  const trigger = page.getByRole('button', { name: '创建简历', exact: true })
  const dialog = page.getByRole('dialog', { name: '创建简历' })

  const count = () =>
    page.evaluate(() => Number(Reflect.get(window, 'measuredDialogNodes')))

  for (let n = 0; n < 2; n++) {
    await trigger.click()

    await expect(
      dialog.getByRole('button', { name: '关闭创建简历' }),
    ).toBeVisible()

    await expect.poll(count).toBeGreaterThan(0)
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(trigger).toBeFocused()
    await expect.poll(count).toBe(0)
  }
})

for (const path of ['/workspace', '/resume']) {
  test('手机首次导入可以在模板引擎加载完成前粘贴 ' + path, async ({ page }) => {
    let unblock!: () => void

    const waiting = new Promise<void>((resolve) => {
      unblock = resolve
    })

    let requests = 0

    await page.goto(path, { waitUntil: 'networkidle' })

    await page.route('**/assets/template-source-*.js', async (route) => {
      requests++
      await waiting
      await route.continue()
    })

    try {
      await page.getByRole('button', { name: '导入旧简历', exact: true }).tap()

      const panel = page.getByRole('dialog')
      const paste = panel.getByRole('button', { name: '粘贴文字', exact: true })

      await expect(paste).toBeVisible()
      await paste.tap()

      const field = panel.getByLabel('简历内容', { exact: true })

      await field.fill('测试文字')
      await expect.poll(() => requests).toBe(1)
      unblock()
      await page.waitForLoadState('networkidle')
      await expect(field).toHaveValue('测试文字')
      await expect(field).toBeFocused()
    } finally {
      unblock()
    }
  })
}
