import { serveTemplate } from '../../support/playwright/template'
import { expect, test } from '../../support/playwright/test'
import { waitForAssistant } from '../fixtures/assistant/actions'
import { makeLink, serveLinks } from './share-center-data'
import { rest } from '../fixtures/mobile-account'

for (const width of [390, 1366]) {
  test(
    '冻结回执超时后重开窗口必须选择原稿或最新内容 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 844 })

      const link = makeLink(1, '历史链接')

      await serveLinks(page, baseURL, [link])
      await serveTemplate(page)
      await page.goto('/tests/browser/fixtures/assistant/assistant.html')
      await waitForAssistant(page)

      const drafts = await page.evaluate(() =>
        ['原始投递内容', '后来编辑的内容'].map((title) =>
          window.assistant.snapshot(title),
        ),
      )

      const requests: { p_operation_id: string; p_snapshot: unknown }[] = []
      let reads = 0

      await page.route(rest + '/resume_config?*', (route) => {
        const { templateBinding, ...fields } = drafts[Math.min(reads++, 1)]

        return route.fulfill({
          json: {
            ...fields,
            template_binding: templateBinding,
            display_name: '全栈开发',
          },
        })
      })

      await page.route(
        'https://p0.invalid/functions/v1/resume-share*',
        (route) => {
          const { command, op } = route.request().postDataJSON()

          if (op !== 'create_release') return route.fallback()

          requests.push({
            p_operation_id: command.p_operation_id,
            p_snapshot: command.p_freeze.snapshot,
          })

          return route.fulfill({
            status: 504,
            json: { message: 'gateway timeout' },
          })
        },
      )

      await page.goto('/share')

      const form = page.getByRole('dialog')
      const submit = form.getByRole('button', { name: '创建分享' })
      const original = form.getByRole('button', { name: '继续用原稿创建' })
      const latest = form.getByRole('button', { name: '改用最新云端内容' })

      async function open() {
        await page.getByRole('button', { name: '新建分享' }).click()

        await form
          .getByRole('combobox', { name: '选择简历', exact: true })
          .click()

        await page.getByRole('option', { name: '全栈开发' }).click()
        await form.getByText('正式投递', { exact: true }).click()
        await submit.click()
        await expect(original).toBeVisible()
        await expect(latest).toBeVisible()
        expect(requests).toHaveLength(1)
      }

      await open()
      await page.keyboard.press('Escape')
      await expect(form).toHaveCount(0)
      await open()
      await original.click()
      await expect.poll(() => requests.length).toBe(2)
      await expect(latest).toBeEnabled()
      expect(requests[1]).toEqual(requests[0])
      expect(reads).toBe(1)
      await latest.click()
      await submit.click()
      await expect.poll(() => requests.length).toBe(3)
      expect(requests[2].p_operation_id).not.toBe(requests[0].p_operation_id)
      expect(JSON.stringify(requests[0].p_snapshot)).toContain('原始投递内容')
      expect(JSON.stringify(requests[2].p_snapshot)).toContain('后来编辑的内容')
    },
  )
}
