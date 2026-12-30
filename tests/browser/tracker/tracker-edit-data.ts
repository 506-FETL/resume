import type { Page } from '../../support/playwright/test'
import { ownerId } from '../../support/playwright/auth'
import { openBoard } from './tracker-board-data'
import { api } from './tracker-workspace-data'

export const salary = '22.5K–35K · 14 薪 + 期权'

export const link = 'https://jobs.example.com/product'

export async function prepareEditor(page: Page, baseURL?: string) {
  const jobs = await openBoard(page, baseURL, (rows) => {
    for (const row of rows.slice(2)) row.position = '软件工程师'

    Object.assign(rows[1], {
      salary,
      recruitment_batch: '秋招',
      job_url: link,
    })
  })

  const target = jobs[1]
  const writes: unknown[] = []

  // 列表摘要不带职位描述，编辑时从详情接口读取。
  const description = {
    jd_text: '维护产品设计系统',
    source: '校招官网',
    jd_updated_at: target.updated_at,
  }

  await page.route(api + 'create_tracker_process', (route) => {
    writes.push('新增职位')

    return route.abort()
  })

  await page.route('https://p0.invalid/rest/v1/job_submissions?*', (route) =>
    route.fulfill({ json: [] }),
  )

  await page.route(api + 'write_tracker_fields*', (route) => {
    const {
      p_job_id: id,
      p_patch: patch,
      p_expected: expected,
    } = route.request().postDataJSON()

    const job = jobs.find((row) => row.id === id)

    if (!job) return route.abort()

    const { jd_text, source, ...summary } = patch
    const updated_at = new Date().toISOString()

    writes.push({ id, patch, expected })
    Object.assign(job, summary, { updated_at })

    if (jd_text !== undefined)
      Object.assign(description, { jd_text, jd_updated_at: updated_at })
    if (source !== undefined) description.source = source

    return route.fulfill({ json: { ...patch, updated_at, ...description } })
  })

  await page.route('https://p0.invalid/rest/v1/company?*', (route) => {
    const request = route.request()
    const query = new URL(request.url()).searchParams
    const job = jobs.find((row) => query.get('id') === 'eq.' + row.id)

    if (!job || query.get('user_id') !== 'eq.' + ownerId) return route.abort()

    if (request.method() !== 'GET') return route.abort()

    const fields = query.get('select')

    if (fields === 'contacts') return route.fulfill({ json: { contacts: [] } })
    if (fields?.includes('jd_text'))
      return route.fulfill({ json: job === target ? description : {} })

    return route.fulfill({
      json: [
        {
          ...job,
          stage_details: [],
          activities: [],
          interview_sub_stages: [],
          job_submissions: [],
        },
      ],
    })
  })

  return {
    target,
    writes,
    detail: page.getByRole('region', { name: '职位详情' }),
    form: page.getByRole('dialog', { name: '编辑职位', exact: true }),
  }
}
