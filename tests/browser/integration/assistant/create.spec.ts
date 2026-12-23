import { expect, test } from '../../../support/playwright/test'
import { openAssistant } from '../../fixtures/assistant/actions'
import { ownerId, signIn } from '../../../support/playwright/auth'

for (const complete of [false, true]) {
  test(`助手新建简历一次提交初始栏目，${complete ? '确认编号后成功' : '缺少编号时提示核对'}`, async ({
    page,
    baseURL,
  }) => {
    await signIn(page)
    await openAssistant(page, baseURL)

    const calls: unknown[] = []
    const reads: string[] = []
    let resumeId = ''

    await page.route('https://p0.invalid/rest/v1/resume_config?*', (route) => {
      if (route.request().method() === 'GET') {
        reads.push(
          new URL(route.request().url()).searchParams.get('resume_id') ?? '',
        )

        return route.fulfill({ json: [] })
      }

      resumeId = route.request().postDataJSON().resume_id

      calls.push({
        method: route.request().method(),
        body: route.request().postDataJSON(),
      })

      return route.fulfill({
        status: 201,
        json: complete ? { resume_id: resumeId } : {},
      })
    })

    await page.evaluate(() => window.assistant.proposeCreate())
    await page.getByRole('button', { name: '确认应用' }).click()

    const result = await page.evaluate(() => window.assistant.result())

    expect(calls).toEqual([
      {
        method: 'POST',
        body: expect.objectContaining({
          user_id: ownerId,
          display_name: '创建验收',
          self_evaluation: { content: '测试内容' },
        }),
      },
    ])

    expect(resumeId).toMatch(/^[0-9a-f-]{36}$/)
    expect(reads).toEqual(complete ? [] : ['eq.' + resumeId])

    if (complete) expect(result).toMatchObject({ ok: true, resumeId })
    else expect(result).toEqual({ error: expect.stringContaining('核对') })
  })
}
