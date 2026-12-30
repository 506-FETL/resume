import { expect, test } from '../../support/playwright/test'
import { openBoard } from './tracker-board-data'
import { api } from './tracker-workspace-data'

test('创建请求返回前收起再打开草稿，只能创建一个职位', async ({
  page,
  baseURL,
}) => {
  const jobs = await openBoard(page, baseURL)
  const [job] = jobs

  await page.route('https://p0.invalid/rest/v1/tracker_companies?*', (route) =>
    route.fulfill({
      json: jobs.map((row) => ({
        id: row.tracker_company_id,
        name: row.company,
        logo: null,
      })),
    }),
  )

  const id = crypto.randomUUID()
  let writes = 0
  let release!: () => void

  const waiting = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route(api + 'create_tracker_process', async (route) => {
    const input = route.request().postDataJSON().p_job

    writes++
    await waiting

    return route.fulfill({
      json: {
        ...job,
        ...input,
        id,
        tracker_company_id: crypto.randomUUID(),
      },
    })
  })

  const header = page.locator('#tracker-add-job')
  const form = page.getByRole('dialog', { name: '新增职位' })
  const submit = form.getByRole('button', { name: '添加职位' })

  await header.click()
  await form.getByLabel('职位名称').fill('项目工程师')
  await form.getByLabel('公司名称').fill('竹林科技')
  await page.getByRole('option', { name: /新建公司.*竹林科技/ }).click()
  await submit.click()

  try {
    await expect.poll(() => writes).toBe(1)
    await header.click()
    await expect(page.locator('#add-position')).toHaveCount(0)
    await expect(header).toHaveAccessibleName('继续填写')
    await header.click()
    await expect(form.getByLabel('职位名称')).toHaveValue('项目工程师')
    await expect(form.getByLabel('公司名称')).toHaveValue('竹林科技')
    await expect(submit).toHaveAttribute('aria-busy', 'true')
    await expect(submit).toBeDisabled()
    await form.press('Control+Enter')
  } finally {
    release()
  }

  await expect(form).toHaveCount(0)

  await expect(
    page.getByRole('button', { name: '查看 竹林科技 项目工程师' }),
  ).toHaveCount(1)

  await expect(header).toHaveAccessibleName('新增职位')
  expect(writes).toBe(1)
})
