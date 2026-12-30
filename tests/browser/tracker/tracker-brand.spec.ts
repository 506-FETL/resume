import { expect, test } from '../../support/playwright/test'
import { openBoard } from './tracker-board-data'
import { api } from './tracker-workspace-data'

const image =
  '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#4746bf"/></svg>'

test('从看板新增，主动搜索品牌、确认域名，暂存后在列表继续并保存', async ({
  page,
  baseURL,
}) => {
  const cdp = await page.context().newCDPSession(page)

  await cdp.send('Page.enable')

  const jobs = await openBoard(page, baseURL)
  const requests: string[] = []
  const writes: Record<string, unknown>[] = []

  await page.route('https://api.brandfetch.io/**', (r) => {
    requests.push(r.request().url())

    return r.fulfill({
      json: [
        {
          name: '云杉',
          domain: 'spruce.example',
          icon: 'https://cdn.brandfetch.io/example/icon.webp?c=tracker-test',
        },
      ],
    })
  })

  await page.route('https://cdn.brandfetch.io/**', (r) =>
    r.fulfill({ contentType: 'image/svg+xml', body: image }),
  )

  await page.route('https://p0.invalid/rest/v1/tracker_companies?*', (r) =>
    r.fulfill({
      json: jobs.map((j) => ({
        id: j.tracker_company_id,
        name: j.company,
        logo: null,
      })),
    }),
  )

  await page.route(api + 'create_tracker_process', (r) => {
    const job = r.request().postDataJSON().p_job

    writes.push(job)

    return r.fulfill({
      json: {
        ...jobs[0],
        ...job,
        id: crypto.randomUUID(),
        tracker_company_id: crypto.randomUUID(),
      },
    })
  })

  await page.getByRole('button', { name: '新增职位', exact: true }).click()

  const form = page.getByRole('dialog', { name: '新增职位' })
  const board = page.getByRole('region', { name: '职位看板' })

  await expect(board).toBeVisible()
  await expect(form).toBeVisible()
  expect((await form.boundingBox())!.width).toBeLessThanOrEqual(501)
  expect((await board.boundingBox())!.width).toBeGreaterThan(800)
  await form.getByLabel('职位名称').fill('项目工程师')
  await form.getByLabel('公司名称').fill('云杉')
  await expect(page.getByRole('option').first()).toContainText('云杉')
  expect(requests).toHaveLength(0)
  await page.getByRole('button', { name: '用公司名搜索 Brandfetch' }).click()

  const brand = page.getByRole('option', { name: /spruce.example/ })

  await expect(brand).toBeVisible()
  expect((await brand.boundingBox())!.width).toBeGreaterThan(230)

  expect(requests).toEqual([
    'https://api.brandfetch.io/v2/search/' +
      encodeURIComponent('云杉') +
      '?c=tracker-test',
  ])

  await brand.click()

  await expect(form.locator('img[src*="/domain/spruce.example/"]')).toHaveCSS(
    'opacity',
    '1',
  )

  await page.keyboard.press('Escape')
  await expect(form).toHaveCount(0)
  await page.getByRole('tab', { name: '切换到列表视图' }).click()
  await page.getByRole('button', { name: '继续填写' }).click()
  await expect(form.getByLabel('职位名称')).toHaveValue('项目工程师')
  await form.getByRole('button', { name: '添加职位' }).click()
  await expect.poll(() => writes.length).toBe(1)

  expect(writes[0]).toMatchObject({
    company: '云杉',
    company_logo: 'domain:spruce.example',
    tracker_company_id: null,
  })

  await expect(form).toHaveCount(0)
})

test('公司换标同步到关联卡片，其他公司独立，移除后恢复首字', async ({
  page,
  baseURL,
}) => {
  const jobs = await openBoard(page, baseURL, (rows) => {
    rows[1].tracker_company_id = rows[0].tracker_company_id
    rows[1].company = rows[0].company
    rows[1].position = '运营'
  })

  await page.route('https://p0.invalid/rest/v1/company?*', (r) =>
    r.fulfill({
      json: [
        {
          ...jobs[0],
          stage_details: [],
          activities: [],
          interview_sub_stages: [],
          job_submissions: [],
        },
      ],
    }),
  )

  await page.route('https://cdn.brandfetch.io/**', (r) =>
    r.fulfill({ contentType: 'image/svg+xml', body: image }),
  )

  const writes: string[] = []

  await page.route(api + 'update_tracker_company_logo', (r) => {
    const { p_company_id, p_logo } = r.request().postDataJSON()

    expect(p_company_id).toBe(jobs[0].tracker_company_id)
    writes.push(p_logo)

    return r.fulfill({ json: { logo: p_logo, changes: {} } })
  })

  await page.getByRole('button', { name: '查看 云杉 产品工程师' }).click()

  const edit = page.getByRole('button', { name: '更换云杉的公司标志' })

  await edit.click()
  await page.getByLabel('公司名称或官网域名').fill('spruce.example')
  await page.getByRole('button', { name: '使用域名' }).click()

  const board = page.getByRole('region', { name: '职位看板' })
  const logos = board.locator('img[src*="spruce.example"]')

  await expect(logos).toHaveCount(2)
  await edit.click()
  await page.getByRole('button', { name: '移除标志' }).click()
  await expect(logos).toHaveCount(0)
  await expect(edit).toContainText('云')
  expect(writes).toEqual(['domain:spruce.example', 'none'])

  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')

    canvas.width = canvas.height = 32
    canvas.getContext('2d')!.fillRect(4, 4, 24, 24)

    return canvas.toDataURL().split(',')[1]
  })

  await edit.click()

  await page
    .locator('[data-slot="popover-content"] input[type=file]')
    .setInputFiles({
      name: 'mark.png',
      mimeType: 'image/png',
      buffer: Buffer.from(png, 'base64'),
    })

  await expect(board.locator('img[src^="data:image/"]')).toHaveCount(2)
  expect(writes[2]).toMatch(/^data:image\/(webp|png);base64,/)
  expect(writes[2].length).toBeLessThanOrEqual(16384)
})
