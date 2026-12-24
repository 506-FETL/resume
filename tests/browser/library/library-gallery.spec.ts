import { expect, test, type Page } from '../../support/playwright/test'
import { openAssistant, waitForAssistant } from '../fixtures/assistant/actions'
import { setupNetwork } from '../../support/playwright/network'
import { signIn } from '../../support/playwright/auth'

const rest = 'https://p0.invalid/rest/v1'

async function openGallery(page: Page, baseURL?: string) {
  await setupNetwork(page, baseURL)
  await signIn(page)
  await page.goto('/tests/browser/fixtures/assistant/assistant.html')
  await waitForAssistant(page)

  const { templateBinding, ...fields } = await page.evaluate(() =>
    window.assistant.snapshot('协作编辑与文档管理'),
  )

  const names = [
    '全栈开发',
    '示例简历',
    '示例简历',
    '前端工程师（内容管理与用户体验平台）',
    '界面研发',
  ]

  const rows = names.map((display_name, index) => ({
    display_name,
    resume_id: '00000000-0000-4000-8000-00000000001' + index,
    type: 'default',
    created_at: '2026-11-01T00:00:00Z',
    updated_at: `2026-12-1${5 - index}T00:00:00Z`,
    template_binding: templateBinding,
  }))

  let listReads = 0
  const detailReads: string[] = []

  await page.route(rest + '/rpc/get_resume_library_counts', (r) =>
    r.fulfill({
      json: { all: 5, roots: 5, variants: 0, readyVariants: 0, pending: 0 },
    }),
  )

  await page.route(rest + '/resume_config?*', (route) => {
    const query = new URL(route.request().url()).searchParams
    const id = query.get('resume_id')?.slice(3)

    if (!id) {
      listReads++

      return route.fulfill({ json: query.get('offset') === '0' ? rows : [] })
    }

    const row = rows.find((item) => item.resume_id === id)

    detailReads.push(id)

    if (
      id === rows[1].resume_id &&
      detailReads.filter((key) => key === id).length === 1
    )
      return route.fulfill({ status: 403, json: { message: '预览暂不可用' } })

    return route.fulfill({
      json: [
        { ...fields, ...row, font: { fontFamily: 'tinos', fontSize: 14 } },
      ],
    })
  })

  await page.goto('/resume')

  const cards = page.locator('[data-resume-row]')

  await expect(cards).toHaveCount(5, { timeout: 15000 })

  return { cards, detailReads, listReads: () => listReads }
}

test('画廊按实际宽度排布，纸张预览可单独重试，放大复用正文并回焦', async ({
  page,
  baseURL,
  browserName,
}) => {
  await page.setViewportSize({ width: 1640, height: 995 })

  const fonts: string[] = []

  page.on('request', (request) => {
    if (
      request.resourceType() === 'font' &&
      /noto-sans-sc|tinos/.test(request.url())
    )
      fonts.push(request.url())
  })

  const { cards, detailReads, listReads } = await openGallery(page, baseURL)
  const first = cards.first()
  const retry = cards.nth(1).getByRole('button', { name: '重试' })

  await expect(retry).toBeInViewport({ ratio: 1, timeout: 15000 })
  await retry.click()

  await expect(cards.locator('[data-resume-preview-state=ready]')).toHaveCount(
    5,
    { timeout: 15000 },
  )

  await expect(
    page.getByRole('link', { name: '浏览简历模板' }),
  ).toHaveAttribute('href', '/template')

  await expect(cards.last()).toBeInViewport({ ratio: 1 })
  expect(detailReads.length).toBe(6)

  const thumbnail = first.locator('[data-resume-runtime-root]').first()

  await expect(thumbnail).toHaveCSS('font-family', /system-ui/)
  expect(fonts).toEqual([])

  const initialReads = listReads()

  const zoom = first.getByRole('button', { name: '放大预览全栈开发' })
  const dialog = page.getByRole('dialog', { name: '全栈开发' })
  const edit = first.locator('[data-resume-edit-trigger]')

  await edit.focus()

  // macOS 的 WebKit 默认用 Option + Tab 遍历按钮。
  await page.keyboard.press(
    browserName === 'webkit' && process.platform === 'darwin'
      ? 'Alt+Tab'
      : 'Tab',
  )

  await expect(zoom).toBeFocused()

  // 模拟视口通知延迟，打开弹窗就应开始正式排版。
  await page.evaluate(() => {
    const observe = IntersectionObserver.prototype.observe

    IntersectionObserver.prototype.observe = function (target) {
      if (
        target.closest('[role=dialog]') &&
        target.hasAttribute('data-resume-preview-state')
      )
        return

      observe.call(this, target)
    }
  })

  for (let i = 0; i < 2; i++) {
    await zoom.press('Enter')

    await expect(
      dialog.locator('[data-resume-preview-state=ready] [inert]'),
    ).toBeVisible()

    await expect(
      dialog.locator('[data-resume-runtime-root]').first(),
    ).toHaveCSS('font-family', /Tinos/)

    expect(fonts.some((url) => url.includes('tinos'))).toBe(true)
    await page.keyboard.press('Escape')
    await expect(zoom).toBeFocused()
    await expect(thumbnail).toHaveCSS('font-family', /system-ui/)
  }

  await zoom.click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await zoom.evaluate((button) => (button as HTMLButtonElement).click())

  await expect(
    dialog.locator('[data-resume-preview-state=ready]'),
  ).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(zoom).toBeFocused()
  expect(detailReads.length).toBe(6)
  expect(listReads()).toBe(initialReads)

  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })
  await edit.hover()

  expect(
    await first
      .locator('.resume-paper')
      .evaluate((el) => getComputedStyle(el).transform),
  ).toBe('none')

  for (const [width, columns] of [
    [1440, 3],
    [1024, 2],
    [768, 2],
    [390, 2],
    [320, 1],
  ]) {
    await page.setViewportSize({ width, height: 844 })

    await expect
      .poll(() =>
        cards.evaluateAll((nodes) => {
          const y = nodes[0].getBoundingClientRect().top

          return nodes.filter(
            (node) => Math.abs(node.getBoundingClientRect().top - y) < 1,
          ).length
        }),
      )
      .toBe(columns)

    const area = await page.getByRole('tabpanel').boundingBox()
    const search = await page.getByRole('searchbox').boundingBox()

    expect(search!.x + search!.width).toBeLessThanOrEqual(
      area!.x + area!.width + 1,
    )

    expect(
      await page
        .getByRole('tabpanel')
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1)

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)
  }

  await edit.click()
  await expect(page).toHaveURL(/\/resume\/editor/)
})

test.describe('手机浏览', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test('从常驻菜单预览与回焦，23 份本地稿翻页时只渲染当页', async ({
    page,
    baseURL,
  }) => {
    await openAssistant(page, baseURL)

    await page.evaluate(async () => {
      await window.assistant.createLocal('前端工程师')

      const path = '/src/modules/resume/adapters/indexeddb/storage/database.ts'

      const { getDB } = (await import(
        path
      )) as typeof import('@/modules/resume/adapters/indexeddb/storage/database')

      const db = await getDB()
      const [original] = await db.getAll('resumes')
      const tx = db.transaction('resumes', 'readwrite')

      for (let i = 0; i < 22; i++) {
        await tx.store.add({
          ...original,
          resume_id: 'local-' + crypto.randomUUID(),
          display_name: '界面设计 ' + i,
          updated_at: new Date(
            Date.parse(original.updated_at) + 1000 + i,
          ).toISOString(),
        })
      }

      await tx.done
    })

    await page.goto('/resume')

    const cards = page.locator('[data-resume-row]')
    const menu = cards.first().getByRole('button', { name: '简历更多操作' })

    await expect(cards).toHaveCount(10, { timeout: 15000 })
    await expect(page.getByRole('tab', { name: '全部' })).toContainText('23')

    await expect(page.getByRole('tabpanel').getByRole('link')).toHaveCount(0)
    await expect(page.getByRole('link', { name: '浏览简历模板' })).toBeVisible()

    await menu.tap()
    await expect(page.getByRole('menuitem', { name: '下载备份' })).toBeVisible()
    await page.getByRole('menuitem', { name: '放大预览' }).tap()

    const dialog = page.getByRole('dialog')

    await expect(
      dialog.locator('[data-resume-preview-state=ready]'),
    ).toBeVisible({ timeout: 15000 })

    await page.keyboard.press('Escape')
    await expect(menu).toBeFocused()
    await page.getByRole('button', { name: '下一页简历' }).tap()

    await expect(
      page.getByRole('navigation', { name: '简历分页' }),
    ).toContainText('第 2 / 3 页')

    await expect(cards).toHaveCount(10)
    await page.getByRole('button', { name: '下一页简历' }).tap()
    await expect(cards).toHaveCount(3)
    await expect(page.getByRole('tabpanel')).toBeFocused()
    await expect(cards.last()).toContainText('本地测试')
    await expect(page.getByRole('tabpanel').getByRole('link')).toHaveCount(0)
    await page.getByRole('link', { name: '浏览简历模板' }).tap()
    await expect(page).toHaveURL(/\/template$/)
  })
})
