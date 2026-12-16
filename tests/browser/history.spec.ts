import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { decode, resumeId, serveCloudResume } from './cloud'
import { openAssistant, signIn } from './page'

test.beforeEach(async ({ page, baseURL }) => {
  await signIn(page)
  await openAssistant(page, baseURL)
})

function restore(page: Page, currentUpdatedAt: string) {
  return page.evaluate(
    async ({ resumeId, currentUpdatedAt }) => {
      const { history, snapshot } = window.assistant
      const { restoreResumeHistoryVersion } = await history()
      const progress: string[] = []

      await restoreResumeHistoryVersion(
        {
          resumeId,
          currentUpdatedAt,
          targetVersion: {
            version_no: 3,
            version_name: null,
            milestone_name: null,
            tags: [],
          },
          strategy: 'with_backup',
          currentSnapshot: snapshot('原文'),
          targetSnapshot: snapshot('历史正文'),
        },
        {
          backupSaved: () => progress.push('backup'),
          currentSaved: (record, data) =>
            progress.push(
              'current',
              record.updated_at!,
              data.self_evaluation.content,
            ),
        },
      ).then(
        () => progress.push('done'),
        (error: Error) => progress.push('failed', error.message),
      )

      return progress
    },
    { resumeId, currentUpdatedAt },
  )
}

test('历史恢复把备份、正文写入、版本记录按顺序执行，冲突后停在备份', async ({
  page,
}) => {
  const cloud = await serveCloudResume(page)
  const currentUpdatedAt = cloud.summary.updated_at
  const versions: string[] = []

  await page.route(
    'https://p0.invalid/rest/v1/resume_config_versions?*',
    (route) => {
      const body = route.request().postDataJSON()

      versions.push(
        [body.source_type, body.snapshot.self_evaluation.content].join('/'),
      )

      return route.fulfill({ json: { ...body, id: versions.length } })
    },
  )

  cloud.summary.updated_at = '2026-12-02T00:00:00.000Z'

  expect(await restore(page, currentUpdatedAt)).toEqual([
    'backup',
    'failed',
    expect.stringMatching(/备份已保留.*其他位置更新/),
  ])

  expect(versions).toEqual(['autosave/原文'])
  expect(cloud.config.self_evaluation.content).toBe('原文')

  const refreshedAt = cloud.summary.updated_at

  expect(await restore(page, refreshedAt)).toEqual([
    'backup',
    'current',
    cloud.summary.updated_at,
    '历史正文',
    'done',
  ])

  expect(versions).toEqual([
    'autosave/原文',
    'autosave/原文',
    'restore/历史正文',
  ])

  expect(cloud.calls).toHaveLength(3)

  const [init, failed, success] = cloud.calls

  for (const save of [failed, success]) {
    expect(save.p_expected_updated_at).toBe(
      save === failed ? currentUpdatedAt : refreshedAt,
    )

    expect(save.p_expected_heads).toEqual(init.p_document.heads)

    expect(save.p_config).toMatchObject({
      self_evaluation: { content: '历史正文' },
      template_binding: cloud.config.template_binding,
    })

    expect(decode(save).self_evaluation.content).toBe('历史正文')
  }
})

test('正文恢复后若追加版本失败，返回明确错误并保留正文完成进度', async ({
  page,
}) => {
  const cloud = await serveCloudResume(page)

  await page.route(
    'https://p0.invalid/rest/v1/resume_config_versions?*',
    (route) => {
      const body = route.request().postDataJSON()

      if (body.source_type === 'restore')
        return route.fulfill({ status: 400, json: { message: '版本写入失败' } })

      return route.fulfill({ json: { ...body, id: 1 } })
    },
  )

  const progress = await restore(page, cloud.summary.updated_at)

  expect(progress).toEqual([
    'backup',
    'current',
    cloud.summary.updated_at,
    '历史正文',
    'failed',
    expect.stringContaining('正文已恢复'),
  ])

  expect(progress.at(-1)).toContain('恢复记录')
  expect(cloud.config.self_evaluation.content).toBe('历史正文')
  expect(decode(cloud.calls.at(-1)!).self_evaluation.content).toBe('历史正文')
})

test('历史基线补齐旧模板后，从同一行读回最新正文和更新时间', async ({
  page,
}) => {
  const cloud = await serveCloudResume(page)
  const binding = cloud.config.template_binding
  const calls: string[] = []

  await page.route('https://p0.invalid/rest/v1/resume_config?*', (route) => {
    const method = route.request().method()

    calls.push(method)

    if (method === 'PATCH') {
      expect(route.request().postDataJSON()).toEqual({
        template_binding: binding,
      })

      cloud.summary.updated_at = '2026-12-02T00:00:00.000Z'
      cloud.config.self_evaluation.content = '并发更新后的内容'

      return route.fulfill({ json: [{ template_binding: binding }] })
    }

    if (calls.length === 1)
      return route.fulfill({
        json: [{ ...cloud.summary, ...cloud.config, template_binding: null }],
      })

    return route.fallback()
  })

  const row = await page.evaluate(async (id) => {
    const { getResumeHistoryResume } = await window.assistant.readHistory()

    return getResumeHistoryResume(id)
  }, resumeId)

  expect(calls).toEqual(['GET', 'PATCH', 'GET'])

  expect(row).toMatchObject({
    self_evaluation: { content: '并发更新后的内容' },
    updated_at: '2026-12-02T00:00:00.000Z',
    template_binding: binding,
  })
})

const rest = 'https://p0.invalid/rest/v1'

async function openComparison(page: Page, detailed = false) {
  const { config, summary } = await serveCloudResume(page)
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
