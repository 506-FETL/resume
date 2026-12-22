import { expect, test } from '../../../support/playwright/test'
import type { Page } from '../../../support/playwright/test'
import { decode, resumeId, serveCloudResume } from '../../fixtures/cloud'
import { openAssistant } from '../../fixtures/assistant/actions'
import { signIn } from '../../../support/playwright/auth'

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
