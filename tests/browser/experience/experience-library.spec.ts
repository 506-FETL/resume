import { expect, test, type Page } from '../../support/playwright/test'
import { setupNetwork } from '../../support/playwright/network'
import { signIn } from '../../support/playwright/auth'

const names = [
  '项目复盘.docx',
  '自我评价',
  '作品集.PDF',
  '设计实习',
  '工作日志'.repeat(24) + '.doc',
  'long-file-name'.repeat(12) + '.xlsx',
  '校内实践',
  '读书笔记',
  '项目需求.md',
  '培训证书.png',
  '跨页记录',
]

const entries = names.map((name, index) => {
  const updatedAt = index < 5 ? '2026-01-10T08:50:00Z' : '2025-12-14T08:50:00Z'
  const file = name.includes('.')

  return {
    name,
    id: '00000000-0000-4000-8000-' + String(index + 1).padStart(12, '0'),
    kind: file ? 'file' : 'paste',
    status: 'ready',
    updatedAt,
    createdAt: updatedAt,
    currentVersionId: null,
    previewText: file ? '' : '梳理设计流程与组件库的维护记录。'.repeat(8),
  }
})

async function openLibrary(page: Page, baseURL?: string) {
  await setupNetwork(page, baseURL)
  await signIn(page)

  const requests: string[] = []

  await page.route('https://p0.invalid/rest/v1/**', async (route) => {
    const url = new URL(route.request().url())

    if (!url.pathname.endsWith('/experience_sources'))
      return route.fulfill({ json: [] })

    const kind = url.searchParams.get('kind')
    const offset = Number(url.searchParams.get('offset'))

    const rows = entries.filter(
      (entry) => !kind || (kind === 'eq.paste') === (entry.kind === 'paste'),
    )

    const items = rows.slice(offset, offset + 10)

    await route.fulfill({
      json: items,
      headers: {
        'access-control-expose-headers': 'content-range',
        'content-range':
          offset + '-' + (offset + items.length - 1) + '/' + rows.length,
      },
    })
  })

  await page.route(
    'https://p0.invalid/functions/v1/experience-sources*',
    async (route) => {
      const body = route.request().postData() ?? ''

      const input = JSON.parse(
        body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1),
      )

      requests.push(input.action)

      if (input.action !== 'list')
        return route.fulfill({
          status: 503,
          json: { error: '暂时无法读取原文' },
        })

      const items = entries.filter((entry) => entry.name.includes(input.query))

      await route.fulfill({
        json: { items, total: items.length, hasMore: false },
      })
    },
  )

  await page.goto('/experience')

  const rows = page.locator('[data-source-id]')

  await expect(rows).toHaveCount(10)

  return { rows, requests }
}

test('职业档案按更新时间跨年分组，切换视图保留批量选择，搜索命中页外资料', async ({
  page,
  baseURL,
}) => {
  const { rows, requests } = await openLibrary(page, baseURL)

  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })

  await expect(button('列表视图')).toHaveAttribute('aria-pressed', 'true')

  await expect(page.getByRole('tabpanel').getByRole('heading')).toHaveText([
    '2026 年1 月',
    '2025 年12 月',
  ])

  await expect(rows.first()).toContainText('DOCX')
  await expect(rows.nth(1)).toContainText('梳理设计流程')
  await expect(rows.nth(2)).toContainText('PDF')
  await expect(page.getByText('原件已保存', { exact: false })).toHaveCount(0)
  await button('批量选择').click()
  await button('选择项目复盘.docx').click()
  await button('网格视图').click()

  await expect(
    page.locator('[data-experience-view=grid] [data-source-id]').first(),
  ).toHaveAttribute('aria-pressed', 'true')

  await button('下一页').click()
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.getByText('已选 2 份')).toBeVisible()
  await button('删除所选').click()

  await expect(page.getByRole('alertdialog').getByRole('listitem')).toHaveText([
    names[0],
    names[10],
  ])

  await button('取消').click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByText('已选 2 份')).toBeVisible()
  await page.getByRole('tab', { name: '全部' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(rows).toHaveCount(6)
  await expect(page.getByText('已选 0 份')).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(rows).toHaveCount(5)
  await button('退出选择').click()
  expect(requests).toEqual([])

  const search = page.getByRole('textbox', { name: '搜索资料名称' })

  await search.fill('跨页')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toHaveAccessibleName('打开跨页记录')
  await button('清除搜索').click()
  await expect(search).toBeFocused()
  await expect(rows).toHaveCount(5)
  expect(requests).toEqual(['list'])
})

test('职业档案的长文件名与摘录在手机、平板、桌面不挤出操作，减少动效时可回焦', async ({
  page,
  baseURL,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })

  const { rows, requests } = await openLibrary(page, baseURL)
  const scroll = page.locator('[data-experience-library-scroll]')

  for (const view of ['列表', '网格']) {
    await page.getByRole('button', { name: view + '视图' }).click()

    await expect(
      page.locator(
        '[data-experience-view=' + (view === '列表' ? 'list' : 'grid') + ']',
      ),
    ).toBeVisible()

    for (const width of [320, 390, 768, 1024, 1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 850 })

      expect(
        await scroll.evaluate((el) => el.scrollWidth - el.clientWidth),
        view + width,
      ).toBeLessThanOrEqual(1)

      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width)

      expect(
        await rows.evaluateAll((elements) =>
          elements.every((el) => el.scrollWidth <= el.clientWidth + 1),
        ),
      ).toBe(true)
    }
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(rows.first()).toHaveAttribute('data-motion', 'false')

  const remove = page.getByRole('button', { name: '删除自我评价' })

  await remove.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(remove).toBeFocused()
  expect(requests).toEqual([])

  const item = page.getByRole('button', { name: '打开自我评价' })

  await item.click()
  await expect(page.getByText('暂时无法读取原文')).toBeVisible()
  await page.getByRole('button', { name: '返回资料库' }).click()
  await expect(item).toBeFocused()
  expect(requests).toEqual(['read'])
})
