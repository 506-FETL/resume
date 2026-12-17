import { expect, test } from '@playwright/test'
import { setupNetwork, signIn, waitForAssistant } from './page'
import { resumeId, serveCloudResume } from './cloud'

const rest = 'https://p0.invalid/rest/v1'

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)
  await signIn(page)

  await page.route(rest + '/rpc/get_app_github_stars', (route) =>
    route.fulfill({ json: null }),
  )

  await page.setViewportSize({ width: 390, height: 844 })
})

test('分享管理区分缺少简历和缺少链接，明确版本与隐私并回焦', async ({
  page,
}) => {
  let hasResumes = false

  await page.route(rest + '/rpc/get_share_management_summary', (route) =>
    route.fulfill({
      json: {
        hasResumes,
        overview: { total: 0, active: 0, views: 0 },
        counts: { all: 0, active: 0, inactive: 0, expired: 0, archived: 0 },
        nextExpiry: null,
      },
    }),
  )

  await page.route(rest + '/rpc/get_share_management_cards', (route) =>
    route.fulfill({ json: [] }),
  )

  await page.route(rest + '/rpc/get_share_resume_options', (route) =>
    route.fulfill({
      json: [
        { resume_id: resumeId, display_name: '工作简历' },
        {
          resume_id: '00000000-0000-4000-8000-000000000003',
          display_name: '其他简历',
        },
      ],
    }),
  )

  const versionReads: string[] = []

  await page.route(rest + '/rpc/get_share_version_options', (route) => {
    versionReads.push(route.request().postDataJSON().p_resume_id)

    return route.fulfill({
      json: [
        {
          id: 128,
          version_no: 3,
          version_name: '研发版',
          created_at: '2026-12-14T00:00:00Z',
        },
      ],
    })
  })

  await page.goto('/share')
  await expect(page.getByText('分享需要云端简历')).toBeVisible()

  await expect(
    page.getByRole('link', { name: '前往我的简历' }),
  ).toHaveAttribute('href', '/resume')

  const create = page.getByRole('button', { name: '新建分享' })

  await expect(create).toHaveCount(0)

  await expect(
    page.getByRole('combobox', { name: /按分享状态筛选/ }),
  ).toHaveCount(0)

  await expect(page.getByLabel('分享概览')).toHaveCount(0)
  hasResumes = true
  await page.reload()
  await expect(page.getByText('还没有分享链接')).toBeVisible()
  await expect(create).toHaveCount(1)
  await create.press('Enter')

  const drawer = page.getByRole('dialog')

  const version = drawer.getByRole('combobox', { name: /分享版本/ })
  const resume = drawer.getByRole('combobox', { name: '选择简历', exact: true })

  await expect(version).toBeDisabled()
  await expect(drawer.getByRole('radio', { name: '请人审阅' })).toBeChecked()
  await drawer.getByRole('switch', { name: /手机号/ }).click()
  await expect(drawer.getByRole('switch', { name: /邮箱/ })).toBeChecked()
  await expect(drawer.getByRole('switch', { name: /评论/ })).toBeChecked()
  await resume.click()
  await page.getByRole('option', { name: '工作简历' }).click()
  await expect(version).toContainText('随编辑更新')
  expect(versionReads).toEqual([])
  await version.press('Enter')
  await page.getByRole('option', { name: /研发版/ }).click()
  expect(versionReads).toEqual([resumeId])

  for (const name of ['正式投递', '公开展示', '请人审阅']) {
    await drawer.getByText(name, { exact: true }).click()
    await expect(drawer.getByRole('radio', { name })).toBeChecked()
    await expect(version).toContainText('固定版本 · V3 · 研发版')
  }

  await resume.click()
  await page.getByRole('option', { name: /工作简历/ }).click()
  await expect(version).toContainText('固定版本 · V3 · 研发版')
  await resume.click()
  await page.getByRole('option', { name: '其他简历' }).click()
  await expect(version).toHaveText('随编辑更新')
  await drawer.getByText('正式投递', { exact: true }).click()
  await expect(version).toHaveText('固定版本 · 最新云端内容')
  await page.keyboard.press('Escape')
  await expect(create).toBeFocused()
  await create.press('Enter')
  await expect(version).toBeDisabled()
  await expect(drawer.getByRole('radio', { name: '请人审阅' })).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(create).toBeFocused()
})

test('历史版本列表失败可重试，空账户不显示无效控件', async ({ page }) => {
  let failing = true

  await page.route(rest + '/resume_config?*', (route) =>
    failing
      ? route.fulfill({ status: 403, json: { message: '列表读取失败' } })
      : route.fulfill({ json: [] }),
  )

  await page.goto('/history')
  await expect(page.getByText('简历列表暂时不可用')).toBeVisible()
  failing = false
  await page.getByRole('button', { name: '重新加载' }).click()
  await expect(page.getByText('同步后即可保存版本')).toBeVisible()

  await expect(
    page.getByRole('link', { name: '前往我的简历' }),
  ).toHaveAttribute('href', '/resume')

  await expect(
    page.getByRole('button', { name: /选择简历|保存.*版本/ }),
  ).toHaveCount(0)
})

test('历史版本先选云端简历，保存首版后显示版本记录', async ({ page }) => {
  await page.goto('/tests/browser/assistant.html')
  await waitForAssistant(page)

  const cloud = await serveCloudResume(page)
  const writes: unknown[] = []

  await page.route(rest + '/resume_config?*', (route) => {
    const params = new URL(route.request().url()).searchParams

    if (params.has('resume_id')) return route.fallback()

    return route.fulfill({
      json: params.get('offset') === '0' ? [cloud.summary] : [],
    })
  })

  await page.route(rest + '/rpc/list_history_version_page', (route) =>
    route.fulfill({
      json: { items: [], total: 0, latest: null },
    }),
  )

  await page.route(rest + '/resume_config_versions?*', (route) => {
    const body = route.request().postDataJSON()

    writes.push(body)

    return route.fulfill({
      json: {
        ...body,
        id: 1,
        version_no: 1,
        created_at: new Date().toISOString(),
      },
    })
  })

  await page.goto('/history')
  await page.getByRole('button', { name: '选择简历', exact: true }).click()
  await page.getByRole('menuitemradio', { name: /测试简历/ }).click()

  const preview = page.getByRole('region', { name: '简历预览' })
  const timeline = page.getByRole('region', { name: '版本记录' })

  await expect(preview).toContainText('原文')
  await expect(timeline).toHaveCount(0)

  const zoom = page.getByRole('button', { name: '放大预览' })

  await expect(zoom).toBeEnabled()

  for (let round = 0; round < 2; round++) {
    await zoom.click()

    const enlarged = page.getByRole('dialog', { name: /简历预览/ })

    await expect(enlarged).toContainText('原文')

    const sheet = enlarged.locator('[data-resume-page]').first()

    const pageWidth = () =>
      sheet.evaluate((el) => el.getBoundingClientRect().width)

    await expect.poll(pageWidth).toBeLessThan(390)
    await enlarged.getByRole('button', { name: '原尺寸' }).click()
    await expect.poll(pageWidth).toBeGreaterThan(700)
    await enlarged.getByRole('button', { name: '适应宽度' }).click()
    await expect.poll(pageWidth).toBeLessThan(390)
    await page.keyboard.press('Escape')
    await expect(zoom).toBeFocused()
  }

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('button', { name: '保存首个版本' }).click()
  await page.getByLabel('版本名称').fill('首份投递稿')
  await page.getByRole('button', { name: '保存为新版本' }).click()

  await expect(
    page.getByText('首份投递稿', { exact: true }).first(),
  ).toBeVisible()

  await expect(page.getByText('已保存至 V1')).toBeVisible()

  await expect(page.getByRole('button', { name: '保存当前版本' })).toHaveCount(
    0,
  )

  await expect(timeline).toBeVisible()

  const first = timeline.locator('[data-history-entry="1"]')

  await first.click()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await expect(preview).toContainText('原文')
  await expect(zoom).toBeEnabled()

  const edit = page.getByRole('button', { name: '编辑信息' })

  await edit.click()

  const editing = page.getByRole('dialog', { name: /编辑版本信息/ })

  await expect(editing.getByLabel('版本名称')).toHaveValue('首份投递稿')
  await expect(editing.getByRole('button', { name: '保存修改' })).toBeDisabled()
  await editing.getByRole('button', { name: '取消', exact: true }).click()
  await expect(edit).toBeFocused()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(preview).toBeVisible()
  await first.focus()
  await first.press('ArrowLeft')

  await expect(
    timeline.locator('[data-history-entry="current"]'),
  ).toHaveAttribute('aria-pressed', 'true')

  expect(writes).toEqual([
    expect.objectContaining({
      resume_id: resumeId,
      version_name: '首份投递稿',
      status: 'frozen',
    }),
  ])
})
