import { expect, test } from '@playwright/test'
import { setupNetwork } from '../../support/playwright/network'

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)
  await page.emulateMedia({ reducedMotion: 'reduce' })
})

const pages = [
  { path: '/workspace', title: '写第一份简历' },
  { path: '/resume', title: '开始写第一份简历' },
] as const

for (const { path, title } of pages) {
  test(path + ' 首帧仅展示骨架，挂载后可以用键盘打开导入', async ({ page }) => {
    let release!: () => void

    const ready = new Promise<void>((resolve) => {
      release = resolve
    })

    await page.route('**/assets/client-*.js', async (route) => {
      await ready
      await route.continue()
    })

    try {
      await page.goto(path, { waitUntil: 'commit' })

      const opening = page.locator(
        path === '/resume' ? '#library-opening' : '#workspace-opening',
      )

      await expect(opening).toBeVisible()
      await expect(opening.getByRole('button')).toHaveCount(0)
    } finally {
      release()
    }

    await expect(page.getByRole('heading', { name: title })).toBeVisible()
    await expect(page.locator('#opening-style')).toHaveCount(0)

    const trigger = page.getByRole('button', {
      name: '导入旧简历',
      exact: true,
    })

    await trigger.press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })
}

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

test('简历库样式预载失败后，正式页面能重新加载样式并打开导入', async ({
  page,
}) => {
  await page.route('**/assets/workspace-app-*.css', (route) => route.abort(), {
    times: 1,
  })

  await page.goto('/resume')
  await expect(page.getByRole('button', { name: '切换导航栏' })).toBeVisible()
  await expect(page.locator('#opening-style')).toHaveCount(0)

  const style = page.locator('link[rel="stylesheet"][href*="/workspace-app-"]')

  await expect(style).toHaveCount(1)

  expect(
    await style.evaluate(
      (link: HTMLLinkElement) => link.sheet?.cssRules.length,
    ),
  ).toBeGreaterThan(0)

  await page.getByRole('button', { name: '导入旧简历', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(1)
})
