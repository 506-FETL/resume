import type { Page } from '@playwright/test'
import { ownerId } from '../../support/playwright/auth'

export const api = 'https://p0.invalid/rest/v1/rpc/'

export async function visit(
  page: Page,
  width = 1640,
  scenario: 'mixed' | 'single' | 'finished' = 'mixed',
  countsUnavailable = () => false,
) {
  const now = new Date()

  const date = (days: number) => {
    const day = new Date(now)

    day.setDate(now.getDate() + days)

    return new Intl.DateTimeFormat('sv-SE').format(day)
  }

  const job = (
    company: string,
    status: string,
    action: string | null,
    days: number | null,
  ) => ({
    id: crypto.randomUUID(),
    user_id: ownerId,
    workflow_revision: 0,
    tracker_company_id: crypto.randomUUID(),
    company,
    position: '产品工程师',
    status,
    location: '杭州',
    salary: null,
    company_logo: null,
    next_action: action,
    next_action_date: days == null ? null : date(days),
    updated_at: now.toISOString(),
    created_at: now.toISOString(),
    archived: false,
    focused_at: null,
    recruitment_batch: null,
    source: '官网',
    resume_id: null,
    job_url: null,
  })

  const jobs =
    scenario === 'finished'
      ? [
          job('远山', 'offer', null, null),
          job('南风', 'rejected', null, null),
          job('木棉', 'rejected', '准备三面', -1),
        ]
      : scenario === 'single'
        ? [job('山谷笔记', 'interview', null, null)]
        : [
            job('山谷笔记', 'interview', '确认二面时间', 0),
            job('小满工作室', 'applied', '询问进度', -1),
            job('云杉', 'saved', '整理作品集', 2),
            job('无界互动', 'assessment', '按时提交在线测评', 3),
            job('远山', 'offer', '终态不再提醒', 0),
            job('南风', 'rejected', '已结束不再提醒', -1),
          ]

  const counts = {
    active:
      scenario === 'finished'
        ? { offer: 1, rejected: 2 }
        : Object.fromEntries(jobs.map((j) => [j.status, 1])),
    archived: {},
    archivedTotal: 0,
    pendingByStage: scenario !== 'mixed' ? {} : { applied: 1, interview: 1 },
    pending: scenario !== 'mixed' ? 0 : 2,
    historicalApplied: 1,
    responded: 1,
  }

  await page.route(api + 'get_tracker_job_counts', (r) =>
    countsUnavailable()
      ? r.fulfill({ status: 403, json: { message: '统计读取失败' } })
      : r.fulfill({ json: counts }),
  )

  await page.route('https://p0.invalid/rest/v1/tracker_companies?*', (r) =>
    r.fulfill({
      json: jobs.map((j) => ({
        id: j.tracker_company_id,
        process_policy: 'single_active',
        company: [{ count: 1 }],
      })),
    }),
  )

  await page.route(api + 'get_tracker_job_page', (route) => {
    const { p_filters: filters, p_status: lane } = route
      .request()
      .postDataJSON()

    const status = filters.status ?? lane

    const json = jobs.filter((job) => {
      if (status && job.status !== status) return false
      if (filters.metric === 'pending')
        return job.status in counts.pendingByStage
      if (filters.metric === 'applied')
        return ['applied', 'assessment', 'interview'].includes(job.status)

      return !filters.metric || job.status === filters.metric
    })

    return route.fulfill({ json })
  })

  await page.setViewportSize({ width, height: 900 })
  await page.goto('/tracker')
}
