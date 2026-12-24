import { expect, test } from '../../support/playwright/test'
import { randomUUID } from 'node:crypto'
import { openAssistant } from '../fixtures/assistant/actions'
import { definition } from '../../support/playwright/template'
import { buildCommentAnchorDocument } from '../../../supabase/functions/shared/resume-comment-core'

for (const width of [1440, 390]) {
  test(
    '访客隐藏联系方式仍可划词评论，权限变化时清除旧引用 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 820 })
      await openAssistant(page, baseURL)

      const snapshot = await page.evaluate(() =>
        window.assistant.snapshot('负责设计团队的工作流程'),
      )

      snapshot.basics.name = '林晓'
      snapshot.basics.phone = 'XXXXXXX'
      snapshot.basics.email = 'XXXXXXX'

      const reference = '2026-12-17'

      const { document, documentHash } = buildCommentAnchorDocument(
        snapshot,
        reference,
      )

      const field = 'self_evaluation/singleton/content'
      const scopeId = randomUUID()
      const shareId = randomUUID()
      const releaseId = randomUUID()
      const anonymousId = randomUUID()
      const threadId = randomUUID()
      const commentId = randomUUID()
      const now = new Date().toISOString()
      let privacy = 'false:false'
      let bootstrapCount = 0
      const writes: unknown[] = []

      await page.route(
        'https://p0.invalid/functions/v1/resume-share*',
        (route) =>
          route.fulfill({
            json: {
              snapshot,
              template_manifest: {
                schemaVersion: 3,
                templateId: definition.templateId,
                templateVersion: definition.version,
                definition,
                assets: [],
              },
              share_id: shareId,
              release_id: releaseId,
              version_id: 12,
              source_kind: 'history',
              document_revision: 1,
              allow_comments: true,
              content_revision: 'document-' + privacy,
              comment_privacy: privacy,
              comment_scope_id: scopeId,
              comment_access_token: 'test',
              comment_access_expires_at: new Date(
                Date.now() + 900000,
              ).toISOString(),
              projection_reference_date: reference,
            },
          }),
      )

      await page.route(
        'https://p0.invalid/functions/v1/resume-comments*',
        (route) => {
          const input = route.request().postDataJSON()

          const send = (data: unknown) =>
            route.fulfill({
              json: {
                ok: true,
                protocolVersion: 1,
                eventSeq: writes.length,
                meta: {
                  authMode: 'anonymous',
                  repair: false,
                  coldStart: false,
                },
                data,
              },
            })

          if (input.op === 'bootstrap_scope') {
            bootstrapCount++

            return send({
              scope: {
                id: scopeId,
                version_id: 12,
                document_revision: 1,
                document_hash: documentHash,
                projection_reference_date: reference,
                anchor_document: {
                  nodes: document.nodes.filter(
                    (n) => !['phone', 'email'].includes(n.fieldKey),
                  ),
                },
              },
              version: { id: 12, version_no: 1, status: 'frozen' },
              threads: [],
              profiles: [],
              threadReadStates: [],
              counts: {},
              accessibleScopes: [],
              lastReadEventSeq: 0,
              scopeRealtime: {
                token: 'test',
                topic: 'test',
                expiresAt: new Date(Date.now() + 900000).toISOString(),
              },
            })
          }
          if (input.op === 'create_anonymous_identity')
            return send({ anonymousId })
          if (input.op === 'create_thread') {
            writes.push(input)

            const comment = {
              id: commentId,
              thread_id: threadId,
              author_kind: 'anonymous',
              author_anonymous_id: anonymousId,
              body: input.body,
              created_at: now,
            }

            return send({
              thread: {
                id: threadId,
                scope_id: scopeId,
                revision: 1,
                anchor: input.anchor,
                anchor_status: 'anchored',
                last_activity_at: now,
                created_at: now,
                comments: [comment],
              },
              comment,
              threadId,
              commentId,
              event: {
                event_seq: 1,
                type: 'thread_created',
                thread_id: threadId,
                created_at: now,
                is_own: true,
              },
              profiles: [],
              counts: { unresolved: 1 },
            })
          }

          return send({
            threads: [],
            events: [],
            hasMore: false,
            throughEventSeq: writes.length,
          })
        },
      )

      await page.goto('/share/view/public-test-share')
      await expect.poll(() => bootstrapCount).toBeGreaterThan(0)

      const text = page
        .locator('[data-comment-node-key="' + field + '"]:visible')
        .first()

      await expect(text).toBeVisible()
      await text.scrollIntoViewIfNeeded()

      const rect = await text.evaluate((element) => {
        const range = window.document.createRange()

        range.selectNodeContents(element)

        const bounds = range.getBoundingClientRect()

        return {
          x: bounds.x,
          y: bounds.y + bounds.height / 2,
          width: bounds.width,
        }
      })

      await page.mouse.move(rect.x + 1, rect.y)
      await page.mouse.down()
      await page.mouse.move(rect.x + rect.width * 0.65, rect.y, { steps: 15 })
      await page.mouse.up()

      await page
        .getByRole('button', { name: /^(已选择.*，)?评论$/ })
        .click({ timeout: 5000 })

      const message = '建议补充你的具体职责'

      await page.getByPlaceholder('写下你的评论…').fill(message)
      await page.getByRole('button', { name: '发送', exact: true }).click()
      await expect.poll(() => writes.length).toBe(1)

      expect(writes[0]).toMatchObject({
        body: message,
        accessKind: 'share',
        anchor: { nodeKey: field },
        anonymous: { id: anonymousId },
        releaseId,
        versionId: 12,
      })

      await expect(
        page.getByText(message, { exact: true }).first(),
      ).toBeVisible()

      const before = bootstrapCount

      privacy = 'true:false'
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect.poll(() => bootstrapCount).toBeGreaterThan(before)
      await expect(page.getByText(message, { exact: true })).toHaveCount(0)
    },
  )
}
