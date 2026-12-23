import { expect, test } from '../../support/playwright/test'
import type { Page } from '../../support/playwright/test'
import { resumeId, serveCloudResume } from '../fixtures/cloud'
import { openAssistant } from '../fixtures/assistant/actions'
import { signIn } from '../../support/playwright/auth'

test.beforeEach(async ({ page, baseURL }) => {
  await signIn(page)
  await openAssistant(page, baseURL)
})

const rest = 'https://p0.invalid/rest/v1'

async function openComparison(page: Page, detailed = false) {
  const { config, summary } = await serveCloudResume(page)

  await page.route(rest + '/rpc/pending_resume_restores', (route) =>
    route.fulfill({ json: [] }),
  )

  const snapshot = structuredClone(config)

  config.job_intent.dateEntry = '随时到岗'

  if (detailed) {
    snapshot.job_intent.intentionalCity = '上海'
    config.job_intent.intentionalCity = '杭州'
    snapshot.basics.phone = '13800000000'
    config.basics.phone = ''
    snapshot.self_evaluation.content =
      '<p>主导搜索性能优化，将页面加载时间从 3 秒缩短至 2 秒。</p>'
    config.self_evaluation.content =
      '<p>主导搜索性能优化，将页面加载时间从 3 秒缩短至 1.2 秒。</p>'
  }

  const version = {
    id: 7,
    resume_id: resumeId,
    version_no: 1,
    version_name: '首份投递稿',
    created_at: '2026-11-02T08:00:00Z',
    source_type: 'manual',
    tags: [],
    projection_reference_date: '2026-11-02',
    milestone_name: null,
    description: null,
  }

  await page.route(rest + '/resume_config?*', (route) => {
    const params = new URL(route.request().url()).searchParams

    if (params.has('resume_id')) return route.fallback()

    // 页面先探测一份简历，展开选择器才从下一条续读。
    const offset = Number(params.get('offset'))

    return route.fulfill({ json: [summary].slice(offset) })
  })

  await page.route(rest + '/rpc/list_history_version_page', (route) =>
    route.fulfill({
      json: {
        items: [version],
        total: 1,
        latest: { id: 7, version_no: 1, content_hash: null },
      },
    }),
  )

  await page.route(rest + '/resume_config_versions?*', (route) =>
    route.fulfill({ json: { snapshot } }),
  )

  await page.goto('/history')
  await page.getByRole('button', { name: '选择简历' }).click()
  await page.getByRole('menuitemradio', { name: /测试简历/ }).click()
  await page.getByRole('button', { name: /首份投递稿/ }).click()

  const open = page.getByRole('button', { name: '与当前版本对比', exact: true })

  await open.click()

  const dialog = page.getByRole('dialog', { name: '版本对比' })

  await expect(dialog.getByText('到岗时间', { exact: true })).toBeVisible()

  return { dialog, open }
}

test('第一版默认与当前内容对比，交换方向和选择同版后重开恢复默认顺序', async ({
  page,
}) => {
  const { dialog, open } = await openComparison(page)
  const swap = dialog.getByRole('button', { name: '交换对比方向' })
  const original = dialog.getByRole('button', { name: '对比基准版本' })
  const target = dialog.getByRole('button', { name: '对比目标版本' })
  const values = dialog.locator('dd')

  await expect(original).toContainText('第 1 版')
  await expect(target).toContainText('当前内容')
  await expect(dialog.getByText('新增', { exact: true })).toBeVisible()
  await expect(values).toHaveText(['未填写', '随时到岗'])
  await swap.focus()
  await page.keyboard.press('Enter')
  await expect(dialog.getByText('清空', { exact: true })).toBeVisible()
  await expect(values).toHaveText(['随时到岗', '未填写'])
  await target.click()
  await page.getByRole('menuitemradio', { name: '当前内容' }).click()
  await expect(dialog.getByText('两版简历的正文内容相同')).toBeVisible()
  await expect(swap).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
  await open.click()
  await expect(values).toHaveText(['未填写', '随时到岗'])
  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
})

test('窄屏对比按版本标明长句，保留上下文，只标出发生变化的数字', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.emulateMedia({ reducedMotion: 'reduce' })

  const { dialog } = await openComparison(page, true)

  await expect(dialog.getByText('4 处改动')).toBeVisible()

  const article = dialog.getByRole('article').filter({ hasText: '自我评价' })

  await article.scrollIntoViewIfNeeded()
  await expect(article.locator('dt')).toHaveText(['第 1 版', '当前内容'])
  await expect(article.locator('del')).toHaveText('2')
  await expect(article.locator('ins')).toHaveText('1.2')
  await expect(article.locator('ins')).toBeInViewport()

  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  )

  await dialog.getByRole('button', { name: '关闭版本对比' }).click()
  await expect(dialog).toBeHidden()
})
