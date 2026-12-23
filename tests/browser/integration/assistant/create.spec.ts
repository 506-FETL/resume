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

for (const separate of [false, true]) {
  test(
    '创建回执丢失后连续查空，刷新后' +
      (separate ? '主动放弃核实并另建' : '找回迟到的提交'),
    async ({ page, baseURL }) => {
      await signIn(page)
      await openAssistant(page, baseURL)
      await page.setViewportSize({ width: 360, height: 760 })

      const ids: string[] = []
      const reads: string[] = []
      let visible = false

      await page.route(
        'https://p0.invalid/rest/v1/resume_config?*',
        (route) => {
          const req = route.request()

          if (req.method() === 'GET') {
            reads.push(new URL(req.url()).searchParams.get('resume_id') ?? '')

            return route.fulfill({
              json: visible ? [{ resume_id: ids[0] }] : [],
            })
          }

          const { resume_id } = req.postDataJSON()

          ids.push(resume_id)

          return ids.length === 1
            ? route.abort('failed')
            : route.fulfill({ status: 201, json: { resume_id } })
        },
      )

      const propose = () =>
        page.evaluate(() => window.assistant.proposeCreate())

      const choose = async (name: string) => {
        await page.getByRole('button', { name, exact: true }).press('Enter')

        return page.evaluate(() => window.assistant.result())
      }

      await propose()
      expect(await choose('确认应用')).toHaveProperty('error')
      await propose()
      expect(await choose('继续核实')).toHaveProperty('error')
      await page.reload()

      await page.waitForFunction(
        () => typeof window.assistant?.proposeCreate === 'function',
      )

      await propose()
      await expect(page.getByText(/上次请求仍可能成功/)).toBeVisible()

      await expect(
        page.getByText(/另建「创建验收」，预填自我评价/),
      ).toBeVisible()

      expect(ids).toHaveLength(1)
      visible = true

      const outcome = await choose(separate ? '放弃核实并另建' : '继续核实')

      expect(outcome).toMatchObject({ ok: true, resumeId: ids.at(-1) })
      expect(ids).toHaveLength(separate ? 2 : 1)

      if (separate) expect(ids[1]).not.toBe(ids[0])

      expect(reads).toEqual(Array(separate ? 2 : 3).fill('eq.' + ids[0]))
    },
  )
}
