import { expect, test } from '../../support/playwright/test'
import { randomUUID } from 'node:crypto'
import { openAssistant } from '../fixtures/assistant/actions'
import { ownerId, signIn } from '../../support/playwright/auth'
import { resumeId, serveCloudResume } from '../fixtures/cloud'
import { buildCommentAnchorDocument } from '../../../supabase/functions/shared/resume-comment-core'

test('查看纸面评论不收起编辑栏，独立打开评论也不展开已收起的编辑栏', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1280, height: 780 })
  await signIn(page)
  await openAssistant(page, baseURL)

  const cloud = await serveCloudResume(page)
  const content = '负责设计团队的工作流程'

  const snapshot = await page.evaluate(
    (text) => window.assistant.snapshot(text),
    content,
  )

  snapshot.basics.name = '林晓'
  snapshot.project_experience.items = ['项目一', '项目二', '项目三'].map(
    (projectName, i) => ({
      ...snapshot.project_experience.items[0],
      entryId: randomUUID(),
      projectName,
      projectInfo: i === 2 ? '测试多页滚动位置与批注。'.repeat(230) : '示例',
    }),
  )
  cloud.config.project_experience = snapshot.project_experience
  cloud.config.basics = snapshot.basics
  cloud.config.self_evaluation = snapshot.self_evaluation

  const reference = '2026-12-17'

  const { document, documentHash } = buildCommentAnchorDocument(
    snapshot,
    reference,
  )

  const nodeKey = 'self_evaluation/singleton/content'
  const node = document.nodes.find((n) => n.nodeKey === nodeKey)!
  const scopeId = randomUUID()
  const threadId = randomUUID()
  const now = new Date().toISOString()

  await page.route(
    'https://p0.invalid/rest/v1/resume_config_versions?*',
    (route) => route.fulfill({ json: [] }),
  )

  await page.route(
    'https://p0.invalid/functions/v1/resume-comments*',
    (route) => {
      const { op } = route.request().postDataJSON()

      const data =
        op === 'bootstrap_scope'
          ? {
              scope: {
                id: scopeId,
                version_id: 12,
                document_revision: 1,
                document_hash: documentHash,
                projection_reference_date: reference,
                anchor_document: document,
              },
              version: { id: 12, version_no: 1, status: 'active' },
              threads: [
                {
                  id: threadId,
                  scope_id: scopeId,
                  revision: 1,
                  anchor_status: 'anchored',
                  anchor: {
                    nodeKey,
                    startGraphemeOffset: 0,
                    endGraphemeOffset: 4,
                    blockOrdinal: 0,
                    exactQuote: content.slice(0, 4),
                    prefix: '',
                    suffix: content.slice(4),
                    nodeTextHash: node.nodeTextHash,
                    createdAtContentHash: documentHash,
                  },
                  created_at: now,
                  last_activity_at: now,
                  comments: [
                    {
                      id: randomUUID(),
                      thread_id: threadId,
                      author_kind: 'user',
                      author_user_id: ownerId,
                      body: '建议补充项目结果',
                      created_at: now,
                    },
                  ],
                },
              ],
              profiles: [],
              threadReadStates: [],
              counts: { unresolved: 1 },
              accessibleScopes: [],
              lastReadEventSeq: 0,
              scopeRealtime: {
                token: 'test',
                topic: 'test',
                expiresAt: new Date(Date.now() + 900000).toISOString(),
              },
            }
          : { threads: [], events: [], hasMore: false, throughEventSeq: 0 }

      return route.fulfill({
        json: {
          ok: true,
          protocolVersion: 1,
          eventSeq: 0,
          meta: { authMode: 'local_jwks', repair: false, coldStart: false },
          data,
        },
      })
    },
  )

  await page.goto('/resume/editor?resumeId=' + resumeId)

  const button = (name: string) =>
    page.getByRole('button', { name, exact: true }).first()

  const paper = page.locator('[data-resume-page]').first()
  const panel = page.locator('[data-resume-check-workspace]:visible')
  const comments = page.getByRole('dialog', { name: '简历评论' })

  await expect(page.locator('[data-resume-page]').last()).toContainText(
    content,
    { timeout: 15000 },
  )

  await button('编辑简历').click({ timeout: 5000 })
  await expect(panel).toBeVisible()
  await page.getByRole('tab', { name: '排版' }).click()
  await expect(button('更换模板')).toBeVisible()
  await expect(button('查看此处评论')).toBeVisible()

  await button('查看此处评论').hover()

  const original = await paper.boundingBox()

  await button('查看此处评论').click()
  await expect(comments).toContainText('建议补充项目结果')
  await expect(panel).toBeVisible()
  expect(await paper.boundingBox()).toEqual(original)
  await page.keyboard.press('Escape')
  await expect(comments).toBeHidden()

  await expect(page.getByRole('tab', { name: '排版' })).toHaveAttribute(
    'aria-selected',
    'true',
  )

  await page.getByRole('tab', { name: '编辑', exact: true }).click()
  await page.getByRole('combobox', { name: '切换栏目' }).click()
  await page.getByRole('option', { name: '项目经验' }).click()

  await page
    .getByRole('group', { name: '切换项目经验' })
    .getByRole('button')
    .nth(1)
    .click()

  // 手动翻到末页，避免自动化点击为露出边缘的批注而滚动画布。
  const note = button('查看此处评论')

  await note.evaluate((item) =>
    item.scrollIntoView({ block: 'center', behavior: 'instant' }),
  )

  // 缩放后的批注在 Chromium 上完全可见时，交叉比例也可能略小于 1。
  await expect(note).toBeInViewport({ ratio: 0.999999 })
  await note.hover()

  const before = await paper.boundingBox()

  expect(before!.y).toBeLessThan(0)
  await note.click()
  await expect(comments).toBeVisible()
  expect(await paper.boundingBox()).toEqual(before)
  await page.keyboard.press('Escape')
  await expect(comments).toBeHidden()

  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  )

  expect(await paper.boundingBox()).toEqual(before)

  await button('收起编辑栏').click()
  await button('展开评论').click()
  await expect(comments).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(comments).toBeHidden()
  await expect(panel).toHaveCount(0)
})
