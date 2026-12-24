import { expect, test } from '../../support/playwright/test'
import { openBoard } from './tracker-board-data'

for (const action of ['自动恢复', '重试', '收起再打开']) {
  test(`打开详情后新增分包失败，${action}可重新加载并继续填写`, async ({
    page,
    baseURL,
  }) => {
    const rows = await openBoard(page, baseURL)
    const requests: string[] = []
    const failures = action === '自动恢复' ? 1 : 2

    await page.setViewportSize({ width: 1259, height: 751 })

    await page.route('https://p0.invalid/rest/v1/company?*', (route) =>
      route.fulfill({
        json: [
          {
            ...rows[0],
            stage_details: [],
            activities: [],
            interview_sub_stages: [],
            job_submissions: [],
          },
        ],
      }),
    )

    await page.route(/\/drawer\/add-job\/index\.tsx(?:\?|$)/, (route) => {
      requests.push(route.request().url())

      return requests.length <= failures
        ? route.fulfill({ status: 503, body: 'Unavailable' })
        : route.continue()
    })

    await page.getByRole('button', { name: '查看 云杉 产品工程师' }).click()
    await expect(page.getByRole('region', { name: '职位详情' })).toBeVisible()
    await page.getByRole('button', { name: '新增职位', exact: true }).click()

    if (action !== '自动恢复')
      await expect(page.getByText('暂时无法加载新增职位')).toBeVisible()

    if (action === '重试') {
      await page.getByRole('button', { name: '重试', exact: true }).click()
    } else if (action === '收起再打开') {
      await page.getByRole('button', { name: '收起草稿', exact: true }).click()
      await expect(page.getByRole('region', { name: '职位详情' })).toBeVisible()
      await page.getByRole('button', { name: '新增职位', exact: true }).click()
    }

    const form = page.getByRole('dialog', { name: '新增职位' })

    await expect(form.getByLabel('职位名称')).toBeFocused()
    expect(requests).toHaveLength(failures + 1)
    expect(new Set(requests).size).toBe(requests.length)
    await form.getByLabel('职位名称').fill('开发工程师')
    await form.getByLabel('职位名称').press('Tab')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('region', { name: '职位详情' })).toBeVisible()
    await page.getByRole('button', { name: '继续填写' }).click()
    await expect(form.getByLabel('职位名称')).toHaveValue('开发工程师')
    expect(requests).toHaveLength(failures + 1)
  })
}
