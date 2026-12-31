import { expect, test } from '../../support/playwright/test'
import { signIn } from '../../support/playwright/auth'
import { setupNetwork } from '../../support/playwright/network'

for (const width of [390, 1366]) {
  test(
    '对话搜索保留说明，按 Escape 关闭后回到入口 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 844 })

      await page.emulateMedia({
        reducedMotion: width === 390 ? 'reduce' : 'no-preference',
      })

      await signIn(page)
      await setupNetwork(page, baseURL)

      await page.route(
        'https://p0.invalid/rest/v1/ai_conversations*',
        (route) => route.fulfill({ json: [] }),
      )

      await page.goto('/assistant')

      const trigger = page.getByRole('button', { name: /切换对话/ })
      const dialog = page.getByRole('dialog', { name: '搜索对话历史' })

      await trigger.focus()
      await page.keyboard.press('Control+k')
      await expect(dialog).toBeVisible()

      await expect(
        dialog.getByRole('combobox', { name: '搜索对话历史' }),
      ).toBeFocused()

      await expect(dialog).toHaveAccessibleDescription(
        '搜索会话标题和历史消息正文',
      )

      await expect(
        dialog.getByRole('heading', { name: '搜索对话历史' }),
      ).toHaveCount(1)

      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(trigger).toBeFocused()
      await trigger.click()
      await page.getByRole('button', { name: '搜索全部历史' }).click()

      await expect(
        dialog.getByRole('combobox', { name: '搜索对话历史' }),
      ).toBeFocused()

      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(trigger).toBeFocused()
    },
  )
}
