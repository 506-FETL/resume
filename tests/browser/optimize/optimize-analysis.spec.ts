import { expect, test } from '../../support/playwright/test'
import { openTools } from './optimize-fixture'

function gate() {
  let release!: () => void

  const wait = new Promise<void>((resolve) => {
    release = resolve
  })

  return { release, wait }
}

for (const width of [1440, 320]) {
  test(
    '分析只展示实际进度，保存失败可重试，保存后可查看报告 ' + width,
    async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: width === 320 ? 640 : 900 })

      await page.emulateMedia({
        reducedMotion: width === 320 ? 'reduce' : 'no-preference',
      })

      const revision = crypto.randomUUID()

      const { report } = await openTools(page, baseURL, async () => {
        if (width === 320)
          await page.route('**/rest/v1/ai_connections?*', (route) =>
            route.fulfill({
              json: [
                {
                  id: crypto.randomUUID(),
                  revision,
                  name: '个人连接',
                  model: 'chat',
                  fast_model: '',
                  base_url: 'https://api.openai.com/v1',
                  active: true,
                },
              ],
            }),
          )
      })

      const analysis = gate()
      const saving = gate()
      const newReportId = report.id + 1
      let calls = 0
      let writes = 0
      let saved: Record<string, unknown> | undefined
      let requestId: string

      await page.route(
        'https://p0.invalid/functions/v1/llm-proxy',
        async (route) => {
          expect(route.request().headers()['x-ai-connection']).toBe(
            width === 320 ? revision : undefined,
          )

          calls++
          await analysis.wait

          const content = JSON.stringify({
            scores: report.scores,
            findings: report.findings,
          })

          const chunk = {
            choices: [
              {
                delta: { reasoning_content: '模型内部文字', content },
                finish_reason: 'stop',
              },
            ],
          }

          return route.fulfill({
            contentType: 'text/event-stream',
            body: 'data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n',
          })
        },
      )

      await page.route('https://p0.invalid/rest/v1/ats?*', async (route) => {
        const request = route.request()

        if (request.method() !== 'POST') {
          const filters = new URL(request.url()).searchParams

          if (!filters.has('meta->>requestId')) return route.fallback()

          expect(filters.get('user_id')).toBe('eq.' + report.user_id)
          expect(filters.get('resume_id')).toBe('eq.' + report.resume_id)
          expect(filters.get('meta->>requestId')).toBe('eq.' + requestId)

          return route.fulfill({ json: saved ? [saved] : [] })
        }

        writes++
        await saving.wait

        const data = request.postDataJSON()

        requestId ??= data.meta.requestId
        expect(requestId).toBeTruthy()
        expect(data.meta.requestId).toBe(requestId)

        if (width === 320 || writes > 1)
          saved = { ...report, ...data, id: newReportId }

        if (writes === 1)
          return route.fulfill({
            status: 503,
            json: { message: '写入结果未知' },
          })

        return route.fulfill({ json: saved })
      })

      const start = page.getByRole('button', { name: '重新检测', exact: true })
      const dialog = page.getByRole('dialog', { name: 'ATS 分析过程' })
      const reopen = page.getByRole('button', { name: '查看分析' })
      const overview = page.getByRole('region', { name: '诊断概览' })

      await start.press('Enter')
      await expect(dialog.getByText('测试简历')).toBeVisible()

      await expect(dialog.locator('[aria-current=step]')).toContainText(
        '分析简历内容',
      )

      await expect(dialog.getByText('上传本地简历')).toHaveCount(0)
      await dialog.getByRole('button', { name: '收起' }).click()
      await expect(reopen).toBeFocused()
      await reopen.press('Enter')
      await expect(dialog).toBeVisible()
      analysis.release()

      await expect(dialog.locator('[aria-current=step]')).toContainText(
        '保存报告',
      )

      await expect(dialog).not.toContainText(/模型内部文字|job_match|rationale/)

      await expect(
        dialog.getByRole('button', { name: '查看报告' }),
      ).toHaveCount(0)

      saving.release()
      await expect(dialog.getByRole('alert')).toContainText('不再扣费')
      await expect(dialog.getByRole('listitem').last()).toContainText('未完成')
      await page.keyboard.press('Escape')
      await expect(reopen).toBeFocused()

      await expect(overview.getByRole('meter')).toHaveAttribute(
        'aria-valuenow',
        '78',
      )

      const retrySave = page.getByRole('button', {
        name: '重试保存',
        exact: true,
      })

      await expect(retrySave).toBeVisible()
      await expect(page.locator('#analysis-cost')).toHaveCount(0)

      if (width === 320) {
        await reopen.click()
        await dialog.getByRole('button', { name: '重试保存' }).click()
      } else {
        await retrySave.click()
      }

      await expect(dialog.getByText('检测报告已保存')).toBeVisible()
      await expect(dialog.getByText('已完成', { exact: true })).toHaveCount(4)

      const score = await dialog
        .getByRole('meter')
        .getAttribute('aria-valuenow')

      expect(score).not.toBe('78')
      await dialog.getByRole('button', { name: '查看报告' }).click()

      await expect(
        overview.getByRole('button', { name: '评分详情' }),
      ).toBeFocused()

      await expect(overview.getByRole('meter')).toHaveAttribute(
        'aria-valuenow',
        score!,
      )

      await reopen.click()
      await page.keyboard.press('Escape')
      await reopen.evaluate((element) => (element as HTMLButtonElement).click())
      await expect(dialog.getByText('检测报告已保存')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(reopen).toBeFocused()
      expect(calls).toBe(1)
      expect(writes).toBe(width === 320 ? 1 : 2)
    },
  )
}

test('本地简历上传、失败重试及切换到云端后仍能核对上传状态', async ({
  page,
  baseURL,
}) => {
  const { openAssistant } = await import('../fixtures/assistant/actions')
  const { signIn } = await import('../../support/playwright/auth')

  await signIn(page)
  await openAssistant(page, baseURL)
  await page.evaluate(() => window.assistant.createLocal('本地经历原文'))

  let uploads = 0
  const targets = new Set<string>()
  const upload = gate()

  await page.route('https://p0.invalid/rest/v1/ats?*', (route) =>
    route.fulfill({ json: [] }),
  )

  await page.route(
    'https://p0.invalid/rest/v1/resume_config?*',
    async (route) => {
      if (route.request().method() !== 'POST')
        return route.fulfill({ json: [] })

      uploads++
      targets.add(route.request().postDataJSON().resume_id)
      await upload.wait

      if (uploads === 1)
        return route.fulfill({ status: 400, json: { message: '上传失败' } })

      return route.fulfill({
        json: {
          ...route.request().postDataJSON(),
          updated_at: '2026-11-01T00:00:00Z',
        },
      })
    },
  )

  await page.route('https://p0.invalid/functions/v1/llm-proxy', (route) =>
    route.fulfill({ status: 400, json: { message: '模型不可用' } }),
  )

  await page.goto('/optimize')
  await page.getByRole('button', { name: '选择简历' }).click()
  await page.getByRole('button', { name: /本地测试/ }).click()
  await page.getByRole('button', { name: '开始检测' }).click()

  const dialog = page.getByRole('dialog')
  const step = dialog.getByRole('listitem').first()

  await expect(step).toContainText('上传本地简历进行中')
  upload.release()
  await expect(step).toContainText('未完成')
  await expect(dialog.getByText('本地简历将上传云端')).toBeVisible()
  await dialog.getByRole('button', { name: /重新检测/ }).click()
  await expect(step).toContainText('上传本地简历已完成')

  await expect(
    dialog.getByRole('listitem').filter({ hasText: '分析简历内容' }),
  ).toContainText('未完成')

  await expect(dialog.getByText('本地简历将上传云端')).toHaveCount(0)
  expect(uploads).toBe(2)
  expect(targets.size).toBe(1)
  expect([...targets][0]).toBeTruthy()
})
