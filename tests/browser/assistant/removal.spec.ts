import { test, expect } from '../../support/playwright/test'
import { signIn, ownerId } from '../../support/playwright/auth'
import { setupNetwork } from '../../support/playwright/network'

for (const width of [1280, 390]) {
  test(
    '会话删除只预览数量，取消后回焦，确认仅提交一次 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 820 })

      await page.emulateMedia({
        reducedMotion: width === 390 ? 'reduce' : 'no-preference',
      })

      await signIn(page)
      await setupNetwork(page, baseURL)

      const id = '10000000-0000-4000-8000-000000000001'
      const title = '面试准备'
      const now = new Date().toISOString()
      const writes: unknown[] = []
      const api = 'https://p0.invalid/rest/v1/'

      await page.route(api + 'ai_conversations?*', (route) =>
        route.fulfill({
          json: writes.length
            ? []
            : [
                {
                  id,
                  title,
                  user_id: ownerId,
                  resume_id: null,
                  metadata_revision: 0,
                  created_at: now,
                  updated_at: now,
                },
              ],
        }),
      )

      await page.route(api + 'ai_messages?*', (route) =>
        route.fulfill({ json: [] }),
      )

      await page.route(api + 'rpc/inspect_ai_conversation_removal', (route) =>
        route.fulfill({
          json: {
            id,
            title,
            userId: ownerId,
            messageCount: 3,
            attachmentCount: 1,
          },
        }),
      )

      await page.route(
        'https://p0.invalid/functions/v1/experience-sources*',
        async (route) => {
          const req = route.request()

          const form = await new Response(
            new Uint8Array(req.postDataBuffer()!),
            { headers: { 'content-type': req.headers()['content-type'] } },
          ).formData()

          writes.push(JSON.parse(String(form.get('input'))))

          return route.fulfill({ json: { deleted: true } })
        },
      )

      await page.goto('/assistant')
      await page.getByRole('button', { name: '切换对话：面试准备' }).click()

      const manage = page.getByRole('button', { name: '管理「面试准备」' })
      const dialog = page.getByRole('alertdialog')

      const open = async () => {
        await manage.click()
        await page.getByRole('menuitem', { name: '删除' }).click()
        await expect(dialog).toContainText('3 条消息和 1 份附件')
        await expect(dialog).toContainText('引用的职业档案会保留')
      }

      await open()
      await page.keyboard.press('Escape')
      await expect(manage).toBeFocused()
      await open()
      await dialog.getByRole('button', { name: '取消' }).click()
      await expect(manage).toBeFocused()
      expect(writes).toEqual([])
      await open()
      await dialog.getByRole('button', { name: '删除' }).click()
      await expect(page.getByText('已删除会话')).toBeVisible()
      await expect(manage).toHaveCount(0)

      expect(writes).toEqual([
        {
          action: 'remove-confirmed-conversation',
          conversationId: id,
          ownerId,
        },
      ])
    },
  )
}
