import { expect, test } from '../../support/playwright/test'
import { ownerId, signIn } from '../../support/playwright/auth'
import { setupNetwork } from '../../support/playwright/network'

test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

test('轻点上下文占用查看明细，再次轻点或点外部收起', async ({
  page,
  baseURL,
}) => {
  await signIn(page)
  await setupNetwork(page, baseURL)

  const id = '10000000-0000-4000-8000-000000000004'
  const now = new Date().toISOString()

  await page.addInitScript(
    ({ id, user }) =>
      localStorage.setItem('gresume:assistant:last-conversation:' + user, id),
    { id, user: ownerId },
  )

  await page.route('https://p0.invalid/rest/v1/ai_conversations?*', (route) =>
    route.fulfill({
      json: [
        {
          id,
          title: '面试准备',
          user_id: ownerId,
          resume_id: null,
          created_at: now,
          updated_at: now,
          ai_messages: [
            {
              id: 'answer',
              role: 'assistant',
              user_id: ownerId,
              conversation_id: id,
              created_at: now,
              revision: 0,
              parts: [
                { type: 'text', text: '模拟回答' },
                {
                  type: 'context-usage',
                  model: 'test',
                  inputTokens: 860,
                  outputTokens: 50,
                  estimated: false,
                },
              ],
            },
          ],
        },
      ],
    }),
  )

  await page.goto('/assistant')

  const trigger = page.getByRole('button', { name: /上下文占用/ })
  const details = page.getByRole('dialog', { name: '上下文占用明细' })

  await trigger.tap()
  await expect(details).toContainText('输入 860 · 输出 50')
  await trigger.tap()
  await expect(details).toHaveCount(0)
  await trigger.tap()
  await expect(details).toBeVisible()
  await page.getByText('模拟回答', { exact: true }).tap()
  await expect(details).toHaveCount(0)
})
