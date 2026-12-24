import { expect, test } from '../../../support/playwright/test'
import type { Page } from '../../../support/playwright/test'
import { decode, resumeId, serveCloudResume } from '../../fixtures/cloud'
import { openAssistant } from '../../fixtures/assistant/actions'
import { signIn, ownerId } from '../../../support/playwright/auth'

test.beforeEach(async ({ page, baseURL }) => {
  await signIn(page)
  await openAssistant(page, baseURL)
})

const targetRevision = '2026-11-20T00:00:00.000Z'

function restore(
  page: Page,
  currentUpdatedAt: string,
  operationId = crypto.randomUUID(),
) {
  return page.evaluate(
    async ({
      ownerId,
      resumeId,
      operationId,
      currentUpdatedAt,
      targetRevision,
    }) => {
      const { history, snapshot } = window.assistant
      const { restoreResumeHistoryVersion } = await history()

      const receipt = await restoreResumeHistoryVersion(
        {
          ownerId,
          resumeId,
          operationId,
          currentUpdatedAt,
          targetVersion: { id: 3, version_no: 3, updated_at: targetRevision },
          strategy: 'with_backup',
          currentSnapshot: snapshot('原文'),
        },
        () => {},
      )

      if (receipt.status !== 'committed') return { status: receipt.status }

      return {
        status: receipt.status,
        backup: receipt.backup?.snapshot.self_evaluation.content,
        current: receipt.restored.snapshot.self_evaluation.content,
        version: receipt.restored.version_no,
      }
    },
    { ownerId, resumeId, operationId, currentUpdatedAt, targetRevision },
  )
}

async function serveHistory(page: Page) {
  const cloud = await serveCloudResume(page)

  const snapshot = await page.evaluate(() =>
    window.assistant.snapshot('历史正文'),
  )

  const completed = new Set<string>()
  const actions: string[] = []
  let lost = false

  await page.route(
    'https://p0.invalid/rest/v1/rpc/inspect_resume_restore',
    (route) => {
      const request = route.request().postDataJSON()

      actions.push('inspect')

      expect(request).toMatchObject({
        p_owner: ownerId,
        p_resume_id: resumeId,
        p_target_revision: targetRevision,
        p_with_backup: true,
        p_target_id: 3,
        p_target_no: 3,
      })

      return route.fulfill({ json: completed.has(request.p_operation) })
    },
  )

  await page.route(
    'https://p0.invalid/rest/v1/resume_config_versions?*',
    (route) => {
      actions.push('target')
      expect(route.request().method()).toBe('GET')

      return route.fulfill({
        json: [{ id: 3, version_no: 3, updated_at: targetRevision, snapshot }],
      })
    },
  )

  await page.route(
    'https://p0.invalid/rest/v1/rpc/restore_resume_version',
    (route) => {
      actions.push('commit')

      const body = route.request().postDataJSON()

      expect(body).toMatchObject({
        p_owner: ownerId,
        p_resume_id: resumeId,
        p_with_backup: true,
        p_target_id: 3,
        p_target_no: 3,
        p_target_revision: targetRevision,
        p_expected_heads: null,
      })

      expect(body.p_snapshot.self_evaluation.content).toBe('历史正文')
      expect(decode(body).self_evaluation.content).toBe('历史正文')

      if (body.p_expected_revision !== cloud.summary.updated_at)
        return route.fulfill({
          status: 409,
          json: { code: 'PS409', message: '版本冲突' },
        })

      completed.add(body.p_operation)
      cloud.config.self_evaluation.content = '历史正文'
      cloud.summary.updated_at = '2026-12-10T00:00:00.000Z'

      if (lost) return route.fulfill({ json: {} })

      const row = {
        user_id: ownerId,
        resume_id: resumeId,
        status: 'frozen',
        created_at: cloud.summary.updated_at,
        updated_at: cloud.summary.updated_at,
        version_name: null,
        description: null,
        milestone_name: null,
        tags: [],
        company_id: null,
        submitted_at: null,
        document_revision: 1,
        projection_reference_date: '2026-12-10',
        base_updated_at: body.p_expected_revision,
      }

      return route.fulfill({
        json: {
          operation_id: body.p_operation,
          resume_id: resumeId,
          target_id: 3,
          target_no: 3,
          replayed: false,
          current: cloud.summary,
          restored: {
            ...row,
            id: 5,
            version_no: 5,
            source_type: 'restore',
            content_hash: body.p_content_hash,
          },
          backup: {
            ...row,
            id: 4,
            version_no: 4,
            source_type: 'autosave',
            content_hash: body.p_backup_hash,
          },
        },
      })
    },
  )

  return {
    cloud,
    actions,
    loseReceipt() {
      lost = true
    },
  }
}

test('备份、恢复正文和写入新版本只走一次事务，冲突时没有单独的写入', async ({
  page,
}) => {
  const { cloud, actions } = await serveHistory(page)

  expect(await restore(page, '2026-11-01T00:00:00.000Z')).toEqual({
    status: 'rejected',
  })

  expect(cloud.config.self_evaluation.content).toBe('原文')

  expect(await restore(page, cloud.summary.updated_at)).toEqual({
    status: 'committed',
    backup: '原文',
    current: '历史正文',
    version: 5,
  })

  expect(actions).toEqual([
    'inspect',
    'target',
    'commit',
    'inspect',
    'target',
    'commit',
  ])

  expect(cloud.calls).toEqual([])
})

test('原事务已提交但回执丢失，后续编辑与目标删除都不能诱发二次恢复', async ({
  page,
}) => {
  const { cloud, actions, loseReceipt } = await serveHistory(page)
  const operation = crypto.randomUUID()
  const revision = cloud.summary.updated_at

  loseReceipt()

  expect(await restore(page, revision, operation)).toEqual({
    status: 'unconfirmed',
  })

  cloud.config.self_evaluation.content = '继续编辑'

  await page.route(
    'https://p0.invalid/rest/v1/resume_config_versions?*',
    () => {
      throw Error('目标已删除，不应读取')
    },
  )

  expect(await restore(page, revision, operation)).toEqual({
    status: 'replayed',
  })

  expect(cloud.config.self_evaluation.content).toBe('继续编辑')
  expect(actions).toEqual(['inspect', 'target', 'commit', 'inspect'])
  expect(cloud.calls).toEqual([])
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
