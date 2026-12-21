import { expect, type Page } from '@playwright/test'
import { ownerId, setupNetwork, signIn } from './page'
import { api } from './tracker-workspace-data'

export async function watchWorkspaceChanges(page: Page) {
  const messages = await page.evaluateHandle(() => {
    const channel = new BroadcastChannel('gresume:workspace:changed')
    const updates: unknown[] = []

    channel.onmessage = ({ data }) => updates.push(data)

    return updates
  })

  return () => messages.jsonValue()
}

export async function openBoard(
  page: Page,
  baseURL?: string,
  customize?: (jobs: Array<Record<string, unknown>>) => void,
) {
  await setupNetwork(page, baseURL)
  await signIn(page)

  const names = ['云杉', '木棉', '青松', '红枫', '远山']
  const now = new Date().toISOString()

  const jobs = names.map((company, index) => ({
    id: crypto.randomUUID(),
    user_id: ownerId,
    tracker_company_id: crypto.randomUUID(),
    company,
    position: '产品工程师',
    status: index < 4 ? 'saved' : 'applied',
    board_rank: String(5000000000000000 + (names.length - index) * 1024),
    location: '杭州',
    company_logo: null,
    salary: null,
    next_action: null,
    next_action_date: null,
    archived: false,
    focused_at: null,
    recruitment_batch: null,
    resume_id: null,
    job_url: null,
    created_at: now,
    updated_at: now,
  }))

  customize?.(jobs)

  await page.route(api + 'get_app_github_stars', (r) =>
    r.fulfill({ json: null }),
  )

  await page.route(api + 'get_tracker_job_counts', (r) =>
    r.fulfill({
      json: {
        active: { saved: 4, applied: 1 },
        archived: {},
        archivedTotal: 0,
        pendingByStage: {},
        pending: 0,
        historicalApplied: 1,
        responded: 0,
        unresolvedSubmissions: 0,
      },
    }),
  )

  await page.route('https://p0.invalid/rest/v1/tracker_companies?*', (r) =>
    r.fulfill({
      json: jobs.map((job) => ({
        id: job.tracker_company_id,
        process_policy: 'single_active',
        company: [{ count: 1 }],
      })),
    }),
  )

  await page.route(api + 'get_tracker_job_page', (r) =>
    r.fulfill({ json: jobs }),
  )

  await page.setViewportSize({ width: 1640, height: 900 })
  await page.goto('/tracker')

  await expect(page.getByRole('region', { name: '职位看板' })).toBeVisible()

  return jobs
}
