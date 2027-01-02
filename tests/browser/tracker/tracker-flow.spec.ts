import { expect, test } from '../../support/playwright/test'
import { ownerId, signIn } from '../../support/playwright/auth'
import { setupNetwork } from '../../support/playwright/network'

const api = 'https://p0.invalid/rest/v1'

const companies = [
  { id: 'a12345ab-567d-4f59-bac2-77bf4466c574', name: '青山科技' },
  { id: 'b12345ab-567d-4f59-bac2-77bf4466c574', name: '青山科技' },
]

const counts = {
  active: {},
  archived: {},
  archivedTotal: 0,
  pendingByStage: {},
  pending: 0,
  historicalApplied: 0,
  responded: 0,
}

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)
  await signIn(page)
})

for (const width of [390, 1240]) {
  test(`求职跟进 ${width}px 首条职位由用户决定关联公司，创建后恢复搜索与新增入口`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })

    await page.emulateMedia({
      reducedMotion: width === 390 ? 'no-preference' : 'reduce',
    })

    const writes: unknown[] = []
    const created: { position: string }[] = []
    const errors: string[] = []

    page.on('pageerror', (error) => errors.push(error.message))

    await page.route(api + '/rpc/get_tracker_job_counts', (route) =>
      route.fulfill({
        json: { ...counts, active: writes.length ? { saved: 1 } : {} },
      }),
    )

    await page.route(api + '/rpc/get_tracker_job_page', (route) => {
      const { p_filters } = route.request().postDataJSON()

      return route.fulfill({
        json: created.filter((job) =>
          job.position.includes(p_filters.keyword ?? ''),
        ),
      })
    })

    await page.route(api + '/tracker_companies?*', (route) => {
      const fields = new URL(route.request().url()).searchParams.get('select')

      const json = fields?.includes('position')
        ? companies.map(({ id }, index) => ({
            id,
            company: [{ position: index ? '设计师' : '研发' }],
          }))
        : companies

      return route.fulfill({ json })
    })

    await page.route(api + '/rpc/create_tracker_process', (route) => {
      const { p_job } = route.request().postDataJSON()
      const now = new Date().toISOString()

      writes.push(p_job)

      const row = {
        ...p_job,
        user_id: ownerId,
        workflow_revision: 0,
        tracker_company_id: crypto.randomUUID(),
        created_at: now,
        updated_at: now,
      }

      created.push(row)

      return route.fulfill({ json: row })
    })

    await page.goto('/tracker')

    const search = page.getByRole('searchbox', { name: '搜索职位' })
    const company = page.getByRole('combobox', { name: /公司名称/ })
    const position = page.getByRole('combobox', { name: /职位名称/ })

    await expect(company).toBeVisible()
    await expect(search).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^新增/ })).toHaveCount(0)
    await position.fill('项目经理')
    await position.press('Tab')
    await company.fill('青山科技')

    await expect(page.getByRole('option', { name: /设计师/ })).toBeVisible()
    await company.press('ArrowDown')
    await company.press('ArrowDown')
    await expect(company).toBeFocused()
    await expect(company).toHaveAttribute('aria-controls', /\S+/)

    await expect
      .poll(() =>
        company.evaluate(
          (field) =>
            document.getElementById(
              field.getAttribute('aria-activedescendant') ?? '',
            )?.textContent,
        ),
      )
      .toContain('设计师')

    await company.press('Enter')
    await expect(page.getByText(/已选中公司.*设计师/)).toBeVisible()
    await company.fill('青山科')
    await company.fill('青山科技')
    await company.press('Escape')
    await page.getByRole('button', { name: '添加职位' }).click()
    await expect(company).toBeFocused()
    expect(writes).toEqual([])
    await company.press('ArrowDown')
    await page.getByRole('option', { name: /新建同名公司/ }).click()
    await expect(page.getByText(/将新建/)).toBeVisible()
    await page.getByRole('button', { name: '粘贴职位描述' }).click()

    const disclosure = page.getByText(/职位描述将发往平台 AI 服务/)

    await expect(disclosure).toHaveCount(0)
    await page.getByLabel('职位描述（选填）').fill('项目统筹')
    await expect(disclosure).toBeVisible()
    await page.getByRole('button', { name: '添加职位' }).click()

    await expect(
      page.getByText('项目经理', { exact: true }).first(),
    ).toBeVisible()

    expect(writes).toEqual([
      expect.objectContaining({
        id: expect.any(String),
        company: '青山科技',
        tracker_company_id: null,
        position: '项目经理',
        jd_text: '项目统筹',
      }),
    ])

    await expect(search).toBeVisible()
    await search.fill('不存在的职位')
    await page.getByRole('button', { name: '清除搜索与筛选' }).click()
    await expect(search).toBeFocused()
    await expect(search).toHaveValue('')

    const add = page.getByRole('button', { name: /^新增/ })

    await add.click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(add).toBeFocused()
    expect(errors).toEqual([])
  })
}

test('求职读取失败保留重试，有归档不进入首次填写', async ({ page }) => {
  let failing = true

  await page.route(api + '/rpc/get_tracker_job_counts', (route) =>
    route.fulfill({
      json: { ...counts, archived: { saved: 1 }, archivedTotal: 1 },
    }),
  )

  await page.route(api + '/rpc/get_tracker_job_page', (route) =>
    failing
      ? route.fulfill({ status: 403, json: { message: '暂时无法取得职位' } })
      : route.fulfill({ json: [] }),
  )

  await page.goto('/tracker')
  await expect(page.getByText('职位暂时无法加载')).toBeVisible()
  failing = false
  await page.getByRole('button', { name: '重新加载' }).click()
  await expect(page.getByText('查看已归档')).toBeVisible()
  await expect(page.getByText('记录第一份意向职位')).toHaveCount(0)
  await page.getByRole('button', { name: '查看已归档' }).click()

  await expect(
    page.getByRole('button', { name: /已归档，1 个职位/ }),
  ).toHaveAttribute('aria-pressed', 'true')
})
