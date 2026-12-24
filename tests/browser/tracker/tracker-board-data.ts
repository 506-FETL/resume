import { expect, type Page, type Route } from '../../support/playwright/test'
import { ownerId, signIn } from '../../support/playwright/auth'
import { setupNetwork } from '../../support/playwright/network'
import { api } from './tracker-workspace-data'

export async function readBoardSubmission(route: Route, revision: number) {
  const request = route.request()

  const form = await new Response(request.postData(), {
    headers: { 'Content-Type': request.headers()['content-type'] },
  }).formData()

  const input = JSON.parse(String(form.get('input')))

  expect(input).toMatchObject({
    action: 'record',
    expected_workflow_revision: revision,
    materialKind: 'pending',
  })

  const record = {
    id: input.id,
    user_id: ownerId,
    job_id: input.jobId,
    is_primary: true,
    submitted_on: input.submittedOn,
    material_kind: input.materialKind,
    channel: input.channel,
    note: input.note,
    created_at: new Date().toISOString(),
    supplemented_at: null,
  }

  return { input, record }
}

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
    workflow_revision: 0,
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

export async function prepareMove(
  page: Page,
  baseURL: string | undefined,
  delay: 'read' | 'write' | 'failed-read',
) {
  const [job, other] = await openBoard(page, baseURL)
  const card = page.locator(`[data-motion-drag-item="${job.id}"]`)
  const otherCard = page.locator(`[data-motion-drag-item="${other.id}"]`)
  const writes: Record<string, unknown>[] = []
  const submissions: Record<string, unknown>[] = []
  const reads = { detail: 0, page: 0 }
  const firstVersion = new Date(Date.parse(job.updated_at) + 1000).toISOString()
  let release!: () => void

  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  page.on('request', (request) => {
    if (
      request.method() !== 'OPTIONS' &&
      request.url().startsWith(api + 'get_tracker_job_page')
    )
      reads.page++
  })

  await page.route('https://p0.invalid/rest/v1/company?*', async (route) => {
    reads.detail++

    if (delay !== 'write') await gate
    if (delay === 'failed-read')
      return route.fulfill({ status: 403, json: { message: '读取流程失败' } })

    await route.fulfill({
      json: [
        {
          stage_details: [],
          interview_sub_stages: [],
          activities: [],
          ...job,
          job_submissions: submissions.length
            ? [{ is_primary: true, id: submissions[0].id }]
            : [],
        },
      ],
    })
  })

  await page.route(api + 'move_tracker_job*', async (route) => {
    const body = route.request().postDataJSON()

    writes.push(body)

    if (delay === 'write' && writes.length === 1) await gate

    Object.assign(job, body.p_patch, { updated_at: firstVersion })

    if (body.p_patch?.status) job.workflow_revision++

    await route.fulfill({ json: job })
  })

  await expect(card).toHaveCSS('opacity', '1')

  return {
    card,
    otherCard,
    reads,
    writes,
    submissions,
    firstVersion,
    release,
    id: job.id,
  }
}
