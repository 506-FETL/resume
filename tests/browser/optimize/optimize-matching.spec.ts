import { expect, test } from '../../support/playwright/test'
import { openTools } from './optimize-fixture'
import { resumeId } from '../fixtures/cloud'

for (const width of [390, 1280]) {
  test(
    '本地原句高亮、AI 比对重试与岗位定制入口 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 820 })

      await page.emulateMedia({
        colorScheme: width === 390 ? 'dark' : 'light',
        reducedMotion: width === 390 ? 'reduce' : 'no-preference',
      })

      const { cloud } = await openTools(page, baseURL)

      await page.evaluate(() => {
        navigator.clipboard.writeText = async (text) => {
          document.body.dataset.copied = text
        }
      })

      let calls = 0
      let derivations = 0

      await page.route(
        'https://p0.invalid/rest/v1/rpc/assert_resume_derivation',
        (route) => {
          expect(route.request().postDataJSON()).toEqual({ p_parent: resumeId })
          derivations++

          return route.fulfill({ status: 204 })
        },
      )

      await page.route('https://p0.invalid/functions/v1/llm-proxy', (route) => {
        calls++

        const result =
          calls === 1
            ? {}
            : {
                summary: '有组件开发经验，建议补充性能优化的具体做法。',
                strengths: ['有前端组件开发经验'],
                risks: ['未说明性能优化方法'],
                extractedKeywords: ['React', 'TypeScript', '性能优化'],
                recommendations: ['说明组件在什么业务场景下使用。'],
              }

        const chunk = {
          choices: [
            {
              delta: { content: JSON.stringify(result) },
              finish_reason: 'stop',
            },
          ],
        }

        return route.fulfill({
          contentType: 'text/event-stream',
          body: 'data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n',
        })
      })

      await page.getByRole('button', { name: /按岗位改写/ }).click()

      const d = page.getByRole('dialog', { name: /简历工具/ })

      const button = (name: string) =>
        d.getByRole('button', { name, exact: true })

      await expect(button('林间科技')).toHaveCount(0)
      await expect(d.getByRole('tab')).toHaveCount(3)

      await expect(d.getByLabel('经历原文', { exact: true })).toContainText(
        '商品检索',
      )

      const jd =
        '熟悉 React 和 TypeScript，有组件库开发经验，能独立负责性能优化。'

      await d.getByLabel('职位描述', { exact: true }).fill(jd)

      await expect(
        d.getByLabel('经历原文', { exact: true }).locator('mark').first(),
      ).toHaveText('React')

      await expect(button('生成岗位版简历')).toBeEnabled()
      expect(calls).toBe(0)
      await button('开始 AI 比对').click()
      await button('重试 AI 比对').click()
      await button('查看优势、差距和栏目建议').click()
      await expect(d.getByText(/未说明性能优化方法/)).toBeVisible()
      await button('复制建议').click()

      await expect(page.locator('body')).toHaveAttribute(
        'data-copied',
        /组件在什么业务场景/,
      )

      await button('重新比对').click()
      await expect.poll(() => calls).toBe(3)

      const derive = button('生成岗位版简历')

      await expect(derive).toBeVisible()
      await derive.click()

      const variant = page.getByRole('dialog', { name: '岗位定制' })

      await expect(variant.getByText('岗位版本生成失败')).toBeVisible()
      await variant.getByRole('button', { name: '重试' }).click()
      await expect.poll(() => calls).toBe(5)
      expect(derivations).toBe(2)
      await expect(variant.getByText('岗位版本生成失败')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(derive).toBeFocused()
      await expect(d.getByLabel('职位描述', { exact: true })).toHaveValue(jd)
      expect(cloud.calls).toHaveLength(0)
    },
  )
}
