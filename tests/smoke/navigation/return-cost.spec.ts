import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())

    if (url.pathname.endsWith('/get_app_github_stars'))
      return route.fulfill({ json: null })

    return url.origin === baseURL ? route.continue() : route.abort()
  })
})

test('手机导航聚焦时并行准备账户与抽屉，无需再点按才能加载', async ({
  page,
}) => {
  const files: string[] = []

  page.on('request', (request) => files.push(new URL(request.url()).pathname))
  await page.goto('/login', { waitUntil: 'networkidle' })

  const trigger = page.getByRole('button', { name: '切换导航栏' })

  const entries = () =>
    files.filter((file) => /\/(drawer|nav-user)-.+\.js$/.test(file))

  expect(entries()).toHaveLength(0)
  await trigger.focus()
  await expect.poll(entries, { timeout: 2200 }).toHaveLength(2)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: /未登录/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
})

test('手机导航退出后释放最近一次抽屉，连续打开仍可回焦', async ({
  page,
  browserName,
}) => {
  const session =
    browserName === 'chromium' ? await page.context().newCDPSession(page) : null

  await page.goto('/workspace')

  const trigger = page.getByRole('button', { name: '切换导航栏' })
  const nav = page.getByRole('dialog', { name: '主导航' })

  for (let round = 0; round < 2; round++) {
    await trigger.tap()
    await expect(nav.getByRole('button', { name: /未登录/ })).toBeVisible()

    const brand = nav
      .getByRole('link', { name: 'GResume 展示首页' })
      .locator('img')

    await expect(brand).toHaveAttribute('src', /^data:image\/svg\+xml,/)

    const size = await brand.evaluate(async (image: HTMLImageElement) => {
      await image.decode()

      return [image.clientWidth, image.clientHeight]
    })

    expect(size).toEqual([20, 20])

    expect(
      await page.evaluate(
        () =>
          (
            performance.getEntriesByType(
              'resource',
            ) as PerformanceResourceTiming[]
          ).filter(
            (entry) =>
              (entry.initiatorType === 'img' &&
                entry.name.endsWith('/favicon.svg')) ||
              /\/assets\/favicon-[^/]+\.js$/.test(entry.name),
          ).length,
      ),
    ).toBe(0)

    await page.evaluate(() => {
      const panel = document.querySelector('[data-mobile=true]')

      if (!panel) throw new Error('未找到导航')

      Reflect.set(window, 'lastPanel', new WeakRef(panel))
    })

    await page.keyboard.press('Escape')
    await expect(page.locator('[data-mobile=true]')).toHaveCount(0)
    await expect(trigger).toBeFocused()

    if (session) {
      await expect
        .poll(
          async () => {
            await session.send('HeapProfiler.collectGarbage')

            return page.evaluate(
              () => !Reflect.get(window, 'lastPanel').deref(),
            )
          },
          { timeout: 2400 },
        )
        .toBe(true)
    }
  }
})

test('同一访客再次进入空库和工作台时只数记录，并能发现随后新增的简历', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })

  await page.addInitScript(() => {
    const reads = { indexes: 0, counts: 0 }
    const index = IDBObjectStore.prototype.index
    const count = IDBObjectStore.prototype.count

    IDBObjectStore.prototype.index = function (name) {
      if (this.name === 'resumes') reads.indexes++

      return index.call(this, name)
    }
    IDBObjectStore.prototype.count = function (...args) {
      if (this.name === 'resumes') reads.counts++

      return count.apply(this, args)
    }

    Reflect.set(window, 'resumeReads', reads)
  })

  await page.goto('/resume')

  const library = page.getByRole('region', { name: '创建第一份简历' })

  await expect(library).toHaveAttribute('aria-busy', 'false')

  async function go(label: string) {
    await page.getByRole('button', { name: '切换导航栏' }).tap()

    await page
      .getByRole('dialog', { name: '主导航' })
      .getByRole('link', { name: label, exact: true })
      .tap()

    await expect(page.getByRole('dialog', { name: '主导航' })).toHaveCount(0)
  }

  const read = () => page.evaluate(() => Reflect.get(window, 'resumeReads'))

  await go('工作台')
  await expect(page.getByText('写第一份简历', { exact: true })).toBeVisible()

  await page.evaluate(() =>
    Object.assign(Reflect.get(window, 'resumeReads'), {
      indexes: 0,
      counts: 0,
    }),
  )

  await go('我的简历')
  await expect(library).toHaveAttribute('aria-busy', 'false')
  await expect.poll(read, { timeout: 1300 }).toEqual({ indexes: 0, counts: 1 })
  await go('工作台')
  await expect(page.getByText('写第一份简历', { exact: true })).toBeVisible()
  await expect.poll(read, { timeout: 1300 }).toEqual({ indexes: 0, counts: 2 })

  // 快速核对失败时仍应能从完整读取恢复，不要将异常缓存为空结果。
  const failNextCount = () =>
    page.evaluate(() => {
      const count = IDBObjectStore.prototype.count

      IDBObjectStore.prototype.count = function (...args) {
        if (this.name !== 'resumes') return count.apply(this, args)

        IDBObjectStore.prototype.count = count
        performance.mark('count-failed')

        throw new DOMException('本次计数失败', 'AbortError')
      }
    })

  await failNextCount()
  await go('我的简历')
  await expect(library).toHaveAttribute('aria-busy', 'false')
  await expect.poll(async () => (await read()).indexes).toBeGreaterThan(0)

  const afterLibrary = await read()

  await failNextCount()
  await go('工作台')

  await expect
    .poll(async () => (await read()).indexes)
    .toBeGreaterThan(afterLibrary.indexes)

  await expect(page.getByText('写第一份简历', { exact: true })).toBeVisible()

  expect(
    await page.evaluate(
      () => performance.getEntriesByName('count-failed').length,
    ),
  ).toBe(2)

  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('offline-resumes')

      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })

    const tx = db.transaction('resumes', 'readwrite')
    const at = new Date().toISOString()

    tx.objectStore('resumes').put({
      resume_id: 'local-from-another-tab',
      display_name: '另一窗口的新简历',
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

  await go('我的简历')

  await expect(
    page.getByText('另一窗口的新简历', { exact: true }).first(),
  ).toBeVisible()

  await go('工作台')

  await expect(
    page.getByText('另一窗口的新简历', { exact: true }).first(),
  ).toBeVisible()
})

test('应用 HTML 提前发现公共 UI，展示首页不取工作台代码', async ({
  request,
}) => {
  const app = await (await request.get('/resume')).text()
  const home = await (await request.get('/')).text()

  expect(app).toMatch(/rel="modulepreload"[^>]*workspace-ui-.*\.js/)
  expect(home).not.toMatch(/workspace-ui-/)
})

test('手机导航退出中重开只保留一层，账户菜单仍可操作', async ({ page }) => {
  await page.goto('/resume')

  const trigger = page.getByRole('button', { name: '切换导航栏' })

  await trigger.tap()

  const nav = page.getByRole('dialog', { name: '主导航' })
  const entry = nav.getByRole('button', { name: /未登录/ })

  await entry.click({ trial: true })

  await page.evaluate(() => {
    const popup = document.querySelector('[data-mobile=true]')

    const opener = document.querySelector<HTMLButtonElement>(
      '[data-sidebar=trigger]',
    )

    if (!popup || !opener) throw new Error('未找到导航或打开按钮')

    const observer = new MutationObserver(() => {
      if (popup.getAttribute('data-state') !== 'closed') return

      observer.disconnect()
      performance.mark('reopen-during-exit')
      opener.click()
    })

    observer.observe(popup, {
      attributes: true,
      attributeFilter: ['data-state'],
    })
  })

  await page.keyboard.press('Escape')

  await page.waitForFunction(
    () => performance.getEntriesByName('reopen-during-exit').length === 1,
  )

  await expect(nav).toHaveAttribute('data-state', 'open')
  await expect(page.locator('[data-slot=drawer-overlay]')).toHaveCount(1)
  await entry.tap()
  await expect(page.getByRole('menuitem', { name: '账户设置' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-mobile=true]')).toHaveCount(0)
  await expect(trigger).toBeFocused()
})
