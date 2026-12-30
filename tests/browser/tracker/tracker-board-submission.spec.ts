import { expect, test } from '../../support/playwright/test'
import type { Page, Route } from '@playwright/test'
import {
  openBoard,
  readBoardSubmission,
  watchWorkspaceChanges,
} from './tracker-board-data'
import { api } from './tracker-workspace-data'

const submission = 'https://p0.invalid/functions/v1/job-submissions*'
const details = 'https://p0.invalid/rest/v1/company?*'
const records = 'https://p0.invalid/rest/v1/job_submissions?*'
const warning = '只记录投递，之后不能补传简历原件'

async function readRecord(route: Route, revision = 0) {
  return (await readBoardSubmission(route, revision)).record
}

async function moveByMenu(page: Page, label: string) {
  await page.getByRole('button', { name: /更多操作：云杉/ }).click()
  await page.getByRole('menuitem', { name: '移动到' }).hover()
  await page.getByRole('menuitem', { name: label }).click()
}

test('看板首次快捷投递先说明原件限制，可改用记录投递并取消回焦', async ({
  page,
  baseURL,
}) => {
  const [job] = await openBoard(page, baseURL)
  const menu = page.getByRole('button', { name: /更多操作：云杉/ })
  const writes: string[] = []

  page.on('request', (request) => {
    if (/job-submissions|move_tracker_job/.test(request.url()))
      writes.push(request.url())
  })

  await page.setViewportSize({ width: 920, height: 720 })
  await menu.press('Enter')
  await page.getByRole('menuitem', { name: '移动到' }).press('ArrowRight')

  const target = page.getByRole('menuitem', { name: '已投递', exact: true })

  await expect(target).toHaveAccessibleDescription(warning)
  await expect(target.getByText(warning)).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: '记录投递' })).toBeFocused()
  await page.keyboard.press('Enter')

  const form = page.getByRole('dialog', { name: '记录投递' })

  await expect(form).toContainText(job.company)
  await expect(form.getByLabel('附上投递原件')).toBeVisible()
  await form.getByRole('button', { name: '取消' }).click()
  await expect(menu).toBeFocused()
  expect(writes).toEqual([])
})

test('键盘拖动只有首次进入已投递时提示原件限制，离开即收起', async ({
  page,
  baseURL,
}) => {
  const [first, recorded] = await openBoard(page, baseURL, (jobs) => {
    jobs[1].has_submission = true
  })

  const column = page.locator('[data-stage-column=applied]')
  const notice = column.getByText(warning, { exact: false })
  const slot = column.locator('[data-motion-drag-slot]')

  for (const job of [first, recorded]) {
    const card = page.locator(`[data-motion-drag-item="${job.id}"]`)

    await card.press('Space')
    await page.keyboard.press('ArrowRight')
    await expect(slot).toBeVisible()

    if (job === first) await expect(notice).toBeInViewport({ ratio: 1 })
    else await expect(notice).toHaveCount(0)

    await page.keyboard.press('ArrowRight')
    await expect(notice).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(card).toBeFocused()
  }

  await page.getByRole('button', { name: /更多操作：木棉/ }).click()
  await page.getByRole('menuitem', { name: '移动到' }).hover()

  await expect(
    page.getByRole('menuitem', { name: '已投递', exact: true }),
  ).toBeVisible()

  await expect(page.getByText(warning)).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: '记录投递' })).toHaveCount(0)
})

test('已保存直达测评，刷新后投递仍打勾，查看与补记均不回退', async ({
  page,
  baseURL,
}) => {
  const [job] = await openBoard(page, baseURL)
  const card = page.locator('[data-motion-drag-item="' + job.id + '"]')
  const writes: string[] = []

  await page.route(details, (route) =>
    route.fulfill({
      json: [
        {
          stage_details: [],
          activities: [],
          interview_sub_stages: [],
          ...job,
          job_submissions: writes.includes('投递')
            ? [{ is_primary: true }]
            : [],
        },
      ],
    }),
  )

  await page.route(records, (r) => r.fulfill({ json: [] }))

  await page.route(submission, async (route) => {
    writes.push('投递')

    const json = await readRecord(route, job.workflow_revision)

    await route.fulfill({ json })
  })

  await page.route(api + 'move_tracker_job*', (route) => {
    const patch = route.request().postDataJSON().p_patch

    writes.push(patch.status)
    Object.assign(job, patch)
    job.workflow_revision++

    return route.fulfill({ json: job })
  })

  await moveByMenu(page, '测评中')
  await expect.poll(() => writes).toEqual(['assessment'])

  await expect(card).toHaveAttribute(
    'data-motion-drag-container-id',
    'assessment',
  )

  await page.reload()
  await card.getByRole('button', { name: /查看 云杉/ }).press('Enter')

  const applied = page.getByRole('button', { name: '已投递，已完成' })
  const assessment = page.getByRole('button', { name: '测评中，当前阶段' })

  await expect(applied.locator('svg.lucide-check')).toBeVisible()
  await expect(assessment).toHaveAttribute('aria-current', 'step')

  await expect(
    page.getByRole('button', { name: '筛选中，尚未开始' }),
  ).toBeVisible()

  await assessment.press('ArrowLeft')
  await expect(applied).toBeFocused()
  await page.keyboard.press('Enter')

  const add = page.getByRole('button', { name: '补充投递信息' })
  const dialog = page.getByRole('dialog', { name: '记录投递' })

  for (const close of ['Escape', '取消']) {
    await add.press('Enter')

    await expect(
      dialog.getByRole('button', { name: '投递日期：未设置' }),
    ).toBeVisible()

    if (close === 'Escape') await page.keyboard.press('Escape')
    else await dialog.getByRole('button', { name: close }).click()

    await expect(dialog).toHaveCount(0)
    await expect(add).toBeFocused()
  }

  await expect(assessment).toHaveAttribute('aria-current', 'step')
  expect(writes).toEqual(['assessment'])

  const detail = page.getByRole('region', { name: '职位详情' })

  await detail.getByRole('button', { name: '测评中', exact: true }).click()

  // 卡片会先落位，补记投递后还要单独保存阶段。
  const [moved] = await Promise.all([
    page.waitForResponse((response) => {
      if (!response.url().startsWith(api + 'move_tracker_job')) return false

      const input = response.request().postDataJSON()

      return input?.p_job_id === job.id && input.p_target === 'applied'
    }),
    page.getByRole('menuitem', { name: /^已投递/ }).click(),
  ])

  expect(moved.ok()).toBe(true)
  expect(await moved.json()).toMatchObject({ status: 'applied' })

  await expect(
    page.getByRole('button', { name: '已投递，当前阶段' }),
  ).toBeVisible()

  await expect(dialog).toHaveCount(0)
  await expect(page.getByLabel('投递详情').getByText('日期未知')).toBeVisible()
  await expect(card).toHaveAttribute('data-motion-drag-container-id', 'applied')
  expect(writes).toEqual(['assessment', '投递', 'applied'])
})

test('拖到已投递即时落位，失败回原位，菜单重试时丢失回执只查询一次', async ({
  page,
  baseURL,
}) => {
  const [job] = await openBoard(page, baseURL)
  const updates = await watchWorkspaceChanges(page)
  const card = page.locator('[data-motion-drag-item="' + job.id + '"]')
  const dialog = page.getByRole('dialog', { name: '记录投递' })
  const target = page.locator('[data-motion-drop-container=applied]')
  const writes: Awaited<ReturnType<typeof readRecord>>[] = []
  const reads = { records: 0, detail: 0 }
  let release!: () => void

  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route(submission, async (route) => {
    writes.push(await readRecord(route))

    if (writes.length > 1) return route.fulfill({ status: 503, json: {} })

    await gate

    await route.fulfill({
      status: 409,
      json: { error: '职位已更新，请重试。' },
    })
  })

  await page.route(records, (route) => {
    reads.records++

    return route.fulfill({ json: writes.slice(1) })
  })

  await page.route(details, (route) => {
    reads.detail++

    return route.fulfill({
      json: [
        {
          ...job,
          status: 'applied',
          workflow_revision: 1,
          stage_details: [],
          activities: [],
          interview_sub_stages: [],
          job_submissions: [{ is_primary: true }],
        },
      ],
    })
  })

  await expect(card).toHaveCSS('opacity', '1')

  const from = (await card.boundingBox())!
  const to = (await target.boundingBox())!

  await page.mouse.move(from.x + 75, from.y + 42)
  await page.mouse.down()
  await page.mouse.move(to.x + 70, to.y + 20, { steps: 12 })
  await expect(target.locator('[data-motion-drag-slot]')).toBeVisible()
  await expect(page.getByText('松手后' + warning)).toBeInViewport({ ratio: 1 })
  expect(writes).toEqual([])
  await page.mouse.up()
  await expect(page.getByText('松手后' + warning)).toHaveCount(0)
  await expect(card).toHaveAttribute('data-motion-drag-container-id', 'applied')
  await expect(page.locator('[data-motion-drag-preview]')).toHaveCount(0)
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => writes.length).toBe(1)
  release()
  await expect(page.getByText('职位已更新，请重试。')).toBeVisible()
  await expect(card).toHaveAttribute('data-motion-drag-container-id', 'saved')
  expect(reads).toEqual({ records: 0, detail: 0 })
  expect(await updates()).toEqual([])

  await moveByMenu(page, '已投递')
  await expect.poll(() => reads).toEqual({ records: 1, detail: 1 })
  await expect.poll(updates).toEqual([{ owner: job.user_id, keys: ['jobs'] }])
  await expect(dialog).toHaveCount(0)
  await card.click()

  await expect(
    page.getByRole('button', { name: '已投递，当前阶段' }),
  ).toBeVisible()

  expect(writes).toHaveLength(2)
})

test('看板批量标记为已投递不逐卡弹窗，保留已有的卡片', async ({
  page,
  baseURL,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })

  const jobs = await openBoard(page, baseURL)
  const saved = page.locator('[data-stage-column=saved]')
  const applied = page.locator('[data-stage-column=applied]')
  const writes: string[] = []

  await page.route(submission, async (route) => {
    const record = await readRecord(route)

    writes.push(record.job_id)

    await route.fulfill({ json: record })
  })

  await page.route(details, (route) => {
    const id = new URL(route.request().url()).searchParams.get('id')?.slice(3)

    return route.fulfill({
      json: [
        {
          ...jobs.find((row) => row.id === id),
          status: 'applied',
          workflow_revision: 1,
          stage_details: [],
          activities: [],
          interview_sub_stages: [],
          job_submissions: [{ is_primary: true }],
        },
      ],
    })
  })

  await saved.getByText('云杉').hover()
  await saved.getByRole('checkbox', { name: /选择 云杉/ }).click()
  await saved.getByRole('checkbox', { name: /选择 木棉/ }).click()
  await expect(page.getByText('已选 2 / 5')).toBeVisible()
  await page.getByRole('button', { name: '改阶段' }).click()
  await page.getByRole('menuitem', { name: '标记为已投递' }).click()
  await expect(applied.getByRole('listitem')).toHaveCount(3)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '改阶段' })).toHaveCount(0)
  expect(writes.sort()).toEqual([jobs[0].id, jobs[1].id].sort())
})

test('投递已保存而进度读取失败时只重读，返回已保存后再移入不重复投递', async ({
  page,
  baseURL,
}) => {
  const [job] = await openBoard(page, baseURL)
  const card = page.locator('[data-motion-drag-item="' + job.id + '"]')
  let reads = 0
  let recorded = 0
  const moves: string[] = []

  await page.route(submission, async (route) => {
    recorded++
    job.status = 'applied'
    job.workflow_revision++
    await route.fulfill({ json: await readRecord(route) })
  })

  await page.route(details, (route) => {
    reads++

    if (reads === 1)
      return route.fulfill({ status: 403, json: { message: '读取失败' } })

    return route.fulfill({
      json: [
        {
          ...job,
          stage_details: [
            { stage: 'saved', status: '已完成', start_date: null, notes: '' },
            { stage: 'applied', status: '进行中', start_date: null, notes: '' },
          ],
          activities: [],
          interview_sub_stages: [],
          job_submissions: [{ is_primary: true }],
        },
      ],
    })
  })

  await page.route(api + 'move_tracker_job*', (route) => {
    const { p_patch } = route.request().postDataJSON()

    moves.push(p_patch.status)
    Object.assign(job, p_patch)
    job.workflow_revision++

    return route.fulfill({ json: job })
  })

  await moveByMenu(page, '已投递')
  await expect(page.getByText('投递已保存，职位进度读取失败')).toBeVisible()
  await page.getByRole('button', { name: '重新读取' }).click()
  await expect(card).toHaveAttribute('data-motion-drag-container-id', 'applied')
  await moveByMenu(page, '已保存')
  await expect.poll(() => moves).toEqual(['saved'])
  await moveByMenu(page, '已投递')
  await expect.poll(() => moves).toEqual(['saved', 'applied'])
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await card.click()
  await page.getByRole('button', { name: '已投递，当前阶段' }).click()
  await expect(page.getByLabel('投递详情').getByText('日期未知')).toBeVisible()
  expect({ recorded, reads }).toEqual({ recorded: 1, reads: 2 })
})

test('卡片详情可主动带原件记录，直接标记时无需填写表单', async ({
  page,
  baseURL,
}) => {
  const [job] = await openBoard(page, baseURL)
  let recorded = 0

  await page.route(details, (route) =>
    route.fulfill({
      json: [
        {
          ...job,
          stage_details: [
            {
              stage: 'saved',
              status: recorded ? '已完成' : '进行中',
              start_date: null,
              notes: '',
            },
          ],
          interview_sub_stages: [],
          activities: [],
          job_submissions: recorded ? [{ is_primary: true }] : [],
        },
      ],
    }),
  )

  await page.route(records, (r) => r.fulfill({ json: [] }))

  await page.route(submission, async (route) => {
    recorded++
    job.status = 'applied'
    job.workflow_revision++

    await route.fulfill({ json: await readRecord(route) })
  })

  await page.getByRole('button', { name: /查看 云杉/ }).press('Enter')
  await page.getByRole('button', { name: '已投递，尚未开始' }).click()
  await page.getByRole('button', { name: '记录投递' }).click()

  const dialog = page.getByRole('dialog', { name: '记录投递' })

  await expect(
    dialog.getByRole('checkbox', { name: /附上投递原件/ }),
  ).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(recorded).toBe(0)

  const detail = page.getByRole('region', { name: '职位详情' })

  await detail.getByRole('button', { name: '已保存', exact: true }).click()
  await page.getByRole('menuitem', { name: /^推进到已投递/ }).click()

  await expect(
    page.getByRole('button', { name: '已投递，当前阶段' }),
  ).toBeVisible()

  await expect(dialog).toHaveCount(0)
  await expect(page.getByLabel('投递详情').getByText('日期未知')).toBeVisible()

  await expect(
    detail.getByRole('button', { name: '编辑', exact: true }),
  ).toBeEnabled()

  expect(recorded).toBe(1)
})
