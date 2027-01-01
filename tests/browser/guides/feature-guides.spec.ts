import { expect, test } from '../../support/playwright/test'
import { signIn, ownerId } from '../../support/playwright/auth'
import { openAssistant } from '../fixtures/assistant/actions'
import { resumeId, serveCloudResume } from '../fixtures/cloud'

for (const width of [375, 1366]) {
  test(
    '评论和助手引用只提示一次，关闭后仍可操作原按钮 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 800 })

      await page.emulateMedia({
        reducedMotion: width === 375 ? 'reduce' : 'no-preference',
      })

      await signIn(page)
      await openAssistant(page, baseURL)
      await serveCloudResume(page)

      const api = 'https://p0.invalid/rest/v1/'
      const id = '10000000-0000-4000-8000-000000000001'
      const now = new Date().toISOString()

      await page.route(api + 'ai_conversations?*', (route) =>
        route.fulfill({
          json: [
            {
              id,
              title: '修改简历',
              user_id: ownerId,
              resume_id: resumeId,
              created_at: now,
              updated_at: now,
            },
          ],
        }),
      )

      await page.route(api + 'ai_messages?*', (route) =>
        route.fulfill({
          json: [
            {
              id: '10000000-0000-4000-8000-000000000002',
              conversation_id: id,
              user_id: ownerId,
              created_at: now,
              revision: 0,
              role: 'user',
              parts: [{ type: 'text', text: '修改我的简历' }],
            },
          ],
        }),
      )

      await page.goto('/assistant')

      const guide = page.getByRole('dialog', { name: '引用到对话' })

      await expect(guide).toBeInViewport({ ratio: 1 })
      await guide.getByRole('button', { name: '知道了' }).click()

      const canvas = page.getByRole('button', { name: /^(打开|收起)画布$/ })

      await expect(canvas).toBeFocused()

      const expanded = await canvas.getAttribute('aria-expanded')

      await canvas.click()

      if (width === 375) {
        const drawer = page.getByRole('dialog', { name: '画布' })

        await expect(drawer).toBeVisible()
        await drawer.getByRole('button', { name: '关闭画布' }).click()
        await expect(canvas).toBeFocused()
      } else
        await expect(canvas).toHaveAttribute(
          'aria-expanded',
          expanded === 'true' ? 'false' : 'true',
        )

      await page.route(api + 'resume_config_versions?*', (route) =>
        route.fulfill({ json: [] }),
      )

      await page.goto('/resume/editor?resumeId=' + resumeId)

      const comments = page.getByRole('dialog', { name: '划词评论' })

      await expect(comments).toBeInViewport({ ratio: 1, timeout: 15000 })
      await page.keyboard.press('Escape')
      await expect(comments).toHaveCount(0)

      const bookmark = page.getByRole('button', { name: '展开评论' })

      await page.reload()
      await expect(bookmark).toBeVisible({ timeout: 15000 })
      await expect(comments).toHaveCount(0)
      await bookmark.click()
      await expect(page.getByRole('dialog', { name: '简历评论' })).toBeVisible()

      expect(
        await page.evaluate(
          (owner) =>
            JSON.parse(localStorage.getItem('gresume-feature-guides-v1')!).state
              .dismissed[owner],
          ownerId,
        ),
      ).toEqual(['assistant-quote', 'comments'])
    },
  )
}
