import { expect, test } from '../../support/playwright/test'
import { prepareMobileAccount, rest } from '../fixtures/mobile-account'
import { resumeId } from '../fixtures/cloud'

test.beforeEach(prepareMobileAccount)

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
  await expect(page.getByRole('option', { name: '工作简历' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(resume).toBeFocused()
  await expect(drawer).toHaveAccessibleDescription('选择简历、版本和访问权限。')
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

  await page.setViewportSize({ width: 1366, height: 850 })
  await create.click()
  await drawer.getByRole('button', { name: '关闭分享面板' }).click()
  await create.evaluate((button) => (button as HTMLButtonElement).click())
  await expect(drawer).toHaveAttribute('data-state', 'open')
  await expect(page.locator('[data-slot="drawer-overlay"]')).toHaveCount(1)
  await resume.click()
  await expect(page.getByRole('option', { name: '工作简历' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(resume).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(create).toBeFocused()
  await expect(page.locator('[data-slot="drawer-overlay"]')).toHaveCount(0)
})
