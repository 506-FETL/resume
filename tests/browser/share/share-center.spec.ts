import { expect, test } from '../../support/playwright/test'
import { waitForAssistant } from '../fixtures/assistant/actions'
import { definition } from '../../support/playwright/template'
import { makeLink, serveLinks } from './share-center-data'

test.use({ viewport: { width: 1440, height: 900 } })

test('分享管理单条直达，复制和预览使用完整链接，设置与版本回焦', async ({
  page,
  baseURL,
}) => {
  const link = makeLink(1, '研发内推')

  await serveLinks(page, baseURL, [link])
  await page.goto('/share')

  const detail = page.getByRole('article')
  const url = baseURL + '/share/view/' + link.token

  await expect(detail).toContainText('研发内推')
  await expect(detail).toContainText('显示手机号和邮箱')
  await expect(detail).toContainText('允许评论')
  await expect(detail).not.toContainText(link.token)
  await expect(page.getByLabel('搜索分享链接')).toBeVisible()

  await detail.getByRole('button', { name: '复制链接' }).click()
  await expect(detail.getByRole('button', { name: '链接已复制' })).toBeVisible()

  const open = detail.getByRole('button', { name: /打开分享页/ })
  const address = open.locator(':scope > span')

  await open.hover()
  await expect(address).toHaveCSS('border-bottom-width', '1px')
  await expect(address).not.toHaveCSS('border-bottom-color', 'rgba(0, 0, 0, 0)')
  await open.click()

  expect(
    await page.evaluate(() => [
      sessionStorage.getItem('copied'),
      sessionStorage.getItem('preview'),
    ]),
  ).toEqual([url, url])

  const dialog = page.getByRole('dialog')
  const edit = detail.getByRole('button', { name: '编辑设置' })

  for (const name of ['编辑设置', '更换分享版本']) {
    const trigger = detail.getByRole('button', { name })

    for (let i = 0; i < 2; i++) {
      await trigger.press('Enter')

      await expect(dialog).toContainText(
        name === '编辑设置' ? '编辑分享设置' : '更换分享版本',
      )

      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
    }
  }

  await edit.press('Enter')
  await expect(dialog.getByLabel('链接名称')).toHaveValue('研发内推')
  await page.keyboard.press('Escape')
  await edit.press('Enter')
  await expect(dialog.getByLabel('链接名称')).toHaveValue('研发内推')
  await page.keyboard.press('Escape')
  await expect(edit).toBeFocused()
})

test('分享管理快速换选只使用当前记录，按状态和简历筛选', async ({
  page,
  baseURL,
}) => {
  const second = {
    ...makeLink(2, '投递'),
    purpose: 'application',
    show_phone: false,
    allow_comments: false,
    is_active: false,
  }

  const calls = await serveLinks(page, baseURL, [
    makeLink(1, '初稿'),
    second,
    makeLink(3, '校招', 2, '后端开发'),
  ])

  await page.goto('/share')

  const rows = page.locator('[data-share-row]')

  const detail = page
    .getByRole('article')
    .filter({ has: page.locator('[data-share-row][aria-current=true]') })

  await expect(rows).toHaveCount(3)
  await expect(rows.first()).toHaveAttribute('aria-expanded', 'true')
  await rows.nth(2).press('Enter')
  await rows.nth(1).press('Space')
  await expect(detail).toContainText('固定版本 · V3 · 投递版')
  await expect(detail).toContainText('仅显示邮箱')
  await expect(detail).toContainText('仅查看')
  await detail.getByRole('button', { name: '复制链接' }).click()

  expect(await page.evaluate(() => sessionStorage.getItem('copied'))).toBe(
    baseURL + '/share/view/' + second.token,
  )

  expect(calls).toMatchObject({ cards: 1, stats: 1, options: 0 })

  const more = page.getByRole('button', { name: /更多操作：投递/ })

  await more.click()
  await page.getByRole('menuitem', { name: '编辑设置' }).click()

  await expect(page.getByRole('dialog').getByLabel('链接名称')).toHaveValue(
    '投递',
  )

  await page.keyboard.press('Escape')
  await expect(more).toBeFocused()
  await rows.first().click()
  await expect(detail.getByRole('button', { name: '复制链接' })).toBeVisible()
  await page.getByRole('combobox', { name: /按分享状态/ }).click()
  await page.getByRole('option', { name: /已关闭/ }).click()
  await expect(rows).toHaveCount(1)
  await expect(detail).toContainText('投递')
  await page.getByRole('button', { name: '重置筛选' }).click()
  await page.getByRole('button', { name: /筛选简历/ }).click()
  await page.getByRole('option', { name: '后端开发' }).click()
  await page.keyboard.press('Escape')
  await expect(detail).toContainText('校招')
  await expect(rows).toHaveCount(1)
  expect(calls.options).toBe(1)
})

test('分享管理换页、跨页搜索和无结果后恢复', async ({ page, baseURL }) => {
  const links = Array.from({ length: 21 }, (_, i) =>
    makeLink(i + 1, '投递记录' + (i + 1)),
  )

  await serveLinks(page, baseURL, links)
  await page.goto('/share')

  const detail = page.getByRole('article').first()
  const rows = page.locator('[data-share-row]')

  await expect(rows).toHaveCount(20)
  await page.getByRole('button', { name: '下一页分享' }).click()
  await expect(detail).toContainText('投递记录21')
  await expect(page.getByLabel('搜索分享链接')).toBeVisible()
  await page.getByRole('button', { name: '上一页分享' }).click()
  await expect(rows).toHaveCount(20)

  const search = page.getByLabel('搜索分享链接')

  await search.fill('记录21')
  await expect(detail).toContainText('投递记录21')
  await expect(rows).toHaveCount(1)
  await search.fill('无结果')
  await expect(page.getByText('没有匹配的分享链接')).toBeVisible()
  await expect(page.getByRole('article')).toHaveCount(0)
  await page.getByRole('button', { name: '清空筛选' }).click()
  await expect(rows).toHaveCount(20)
  await expect(search).toBeFocused()
})

test('分享列表缺少设置修订时禁止操作，重试取得有效修订后展示原链接', async ({
  page,
  baseURL,
}) => {
  const link = makeLink(1, '研发内推')
  const calls = await serveLinks(page, baseURL, [link])

  await page.route(
    'https://p0.invalid/rest/v1/rpc/get_share_management_cards',
    (route) =>
      route.fulfill({
        json: [
          {
            ...link,
            settings_revision: undefined,
            filtered_total: 1,
            group_count: 1,
          },
        ],
      }),
    { times: 1 },
  )

  await page.goto('/share')
  await expect(page.getByText('分享链接暂时不可用')).toBeVisible()

  await expect(
    page.getByText('无法核实分享设置的修订，请刷新后重试'),
  ).toBeVisible()

  await expect(page.getByRole('button', { name: '编辑设置' })).toHaveCount(0)
  expect(calls.reads).toEqual([])
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await expect(page.getByRole('article')).toContainText('研发内推')
  await expect(page.getByRole('button', { name: '编辑设置' })).toBeEnabled()
  expect(calls.cards).toBe(1)
})

test('分享管理统计和列表可分别重试', async ({ page, baseURL }) => {
  const calls = await serveLinks(page, baseURL, [
    makeLink(1, '内推'),
    makeLink(2, '校招'),
  ])

  calls.failStats = true
  await page.goto('/share')
  await expect(page.getByRole('article').first()).toContainText('内推')
  await expect(page.getByLabel('分享概览')).toContainText('—')
  calls.failStats = false
  await page.getByRole('button', { name: '重试统计' }).click()
  await expect(page.getByLabel('分享概览')).toContainText('2 个链接')
  expect(calls.cards).toBe(1)

  calls.failList = true
  await page.reload()
  await expect(page.getByText('分享链接暂时不可用')).toBeVisible()
  await expect(page.getByLabel('分享概览')).toContainText('2 个链接')
  calls.failList = false
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await expect(page.getByRole('article').first()).toContainText('内推')
})

test('分享管理窄屏展示长名称与归档，减少动效时能展开权限', async ({
  page,
  baseURL,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 320, height: 640 })

  await serveLinks(page, baseURL, [
    {
      ...makeLink(1, '长名称'.repeat(15), 1, '测试'.repeat(28)),
      show_email: false,
    },
    { ...makeLink(4, ''), archived_at: '2026-01-01T00:00:00Z' },
  ])

  await page.goto('/share')

  const links = page.getByRole('article')
  const first = links.first()
  const second = links.last()

  await expect(links).toHaveCount(2)
  await expect(first).toContainText('仅显示手机号')

  const toggle = first.locator('[data-share-row]')

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  await expect(first).toContainText('随编辑更新')
  await first.getByRole('button', { name: '复制链接' }).click()

  await expect(first.locator('[data-slot=collapsible-content]')).toHaveCSS(
    'animation-name',
    'none',
  )

  await second.locator('[data-share-row]').click()
  await expect(second).toContainText('未设置用途')
  await expect(second).toContainText('暂无访问')

  await expect(
    second.getByRole('button', { name: /打开分享页/ }),
  ).toBeDisabled()

  await expect(second.getByRole('button', { name: '编辑设置' })).toHaveCount(0)

  expect(
    await links.evaluateAll((nodes) =>
      nodes.every((node) => node.scrollWidth <= node.clientWidth),
    ),
  ).toBe(true)
})

test('分享管理只预览选中的公开内容，不计数、不读取受限链接，放大后回焦', async ({
  page,
  baseURL,
}) => {
  const visible = makeLink(1, '审阅')
  const protectedLink = { ...makeLink(2, '招聘'), has_password: true }
  const closed = { ...makeLink(3, '旧稿'), is_active: false }

  const expired = { ...makeLink(4, '过期'), expires_at: '2020-04-03T10:00:00Z' }

  await serveLinks(page, baseURL, [visible, protectedLink, closed, expired])
  await page.goto('/tests/browser/fixtures/assistant/assistant.html')
  await waitForAssistant(page)

  const snapshot = await page.evaluate(() =>
    window.assistant.snapshot('页面验收正文'),
  )

  const reads: unknown[] = []

  await page.route('https://p0.invalid/functions/v1/resume-share*', (route) => {
    reads.push(route.request().postDataJSON())

    return route.fulfill({
      json: {
        snapshot,
        template_manifest: {
          schemaVersion: 3,
          templateId: definition.templateId,
          templateVersion: definition.version,
          definition,
          assets: [],
        },
      },
    })
  })

  await page.goto('/share')

  const zoom = page.getByRole('button', { name: '放大访客预览' })
  const dialog = page.getByRole('dialog')
  const rows = page.locator('[data-share-row]')

  await expect(zoom).toBeVisible()

  for (let i = 0; i < 2; i++) {
    await zoom.press('Enter')
    await expect(dialog).toContainText('页面验收正文')
    await page.keyboard.press('Escape')
    await expect(zoom).toBeFocused()
  }

  await zoom.press('Enter')
  await expect(dialog).toContainText('页面验收正文')
  await page.keyboard.press('Escape')
  await zoom.press('Enter')
  await expect(dialog).toContainText('页面验收正文')
  await page.keyboard.press('Escape')
  await rows.nth(1).click()
  await expect(page.getByText('此链接需要密码')).toBeVisible()

  await expect(page.getByLabel('访客预览', { exact: true })).not.toContainText(
    '页面验收正文',
  )

  await rows.nth(2).press('Enter')
  await expect(page.getByText('链接已关闭')).toBeVisible()
  await rows.last().press('Enter')
  await expect(page.getByText('链接已过期')).toBeVisible()
  expect(reads).toEqual([{ token: visible.token, refresh: true }])
})

test('分享管理预览失败保留操作，窄屏只读取链接列表', async ({
  page,
  baseURL,
}) => {
  const link = makeLink(1, '校招')
  const calls = await serveLinks(page, baseURL, [link])

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/share')
  await expect(page.getByRole('article')).toContainText('校招')
  expect(calls.reads).toHaveLength(0)

  await page.route(
    'https://p0.invalid/functions/v1/resume-share*',
    (route) => route.fulfill({ status: 503, json: { error: 'temporary' } }),
    { times: 1 },
  )

  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(page.getByText('暂时无法预览简历')).toBeVisible()
  await page.getByRole('button', { name: '复制链接' }).click()
  await expect(page.getByRole('button', { name: '链接已复制' })).toBeVisible()
  await page.getByRole('button', { name: '重试预览' }).click()
  await expect(page.getByText('分享链接已失效')).toBeVisible()

  expect(calls).toMatchObject({
    cards: 1,
    stats: 1,
    reads: [{ token: link.token, refresh: true }],
  })
})

test('分享管理收起时可直接复制另一条链接，不应切换展开项', async ({
  page,
  baseURL,
}) => {
  const first = makeLink(1, '内部审阅')
  const second = makeLink(2, '面试')
  const calls = await serveLinks(page, baseURL, [first, second])

  await page.goto('/share')

  const rows = page.locator('[data-share-row]')

  const copy = page
    .getByRole('article')
    .last()
    .getByRole('button', { name: '复制链接' })

  await expect(rows.first()).toHaveAttribute('aria-expanded', 'true')
  await copy.press('Enter')
  await expect(page.getByRole('button', { name: '链接已复制' })).toBeVisible()
  await expect(rows.first()).toHaveAttribute('aria-expanded', 'true')
  await expect(rows.last()).toHaveAttribute('aria-expanded', 'false')

  expect(await page.evaluate(() => sessionStorage.getItem('copied'))).toBe(
    baseURL + '/share/view/' + second.token,
  )

  await expect
    .poll(() => calls.reads)
    .toEqual([{ token: first.token, refresh: true }])
})

test('分享抽屉退出途中启用减少动效会释放遮罩和点击区域', async ({
  page,
  baseURL,
}) => {
  await serveLinks(page, baseURL, [makeLink(1, '审阅')])
  await page.goto('/share')

  const trigger = page.getByRole('button', { name: '新建分享' })
  const drawer = page.locator('[data-slot="drawer-popup"]')

  await trigger.click()
  await expect(drawer).toHaveAttribute('data-state', 'open')

  await drawer.evaluate(async (node) => {
    await Promise.all(
      node.getAnimations().map((animation) => animation.finished),
    )
  })

  await page.keyboard.press('Escape')
  await page.emulateMedia({ reducedMotion: 'reduce' })

  await expect(drawer).toHaveCount(0)
  await expect(page.locator('[data-slot="drawer-overlay"]')).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await trigger.click()
  await expect(drawer).toBeVisible()
})
