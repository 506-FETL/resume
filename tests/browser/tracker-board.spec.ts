import { expect, test, type Page } from '@playwright/test'
import { openBoard, watchWorkspaceChanges } from './tracker-board-data'
import { api } from './tracker-workspace-data'

const item = '[data-motion-drag-item]'
const preview = '[data-motion-drag-preview]'
const slot = '[data-motion-drag-slot]'

async function watchFrames(page: Page, id: string) {
  return page.evaluateHandle((id) => {
    const board = document.querySelector('[aria-label="职位看板"]')!
    const fixed = board.querySelectorAll('[data-motion-drag-item]')[2]
    let blank = 0
    let samples = 0
    let frame = 0

    function measure() {
      const visible = (el: Element | null) =>
        el &&
        el.getClientRects().length &&
        Number(getComputedStyle(el).opacity) > 0

      if (
        !board.isConnected ||
        !fixed.isConnected ||
        (!visible(
          board.querySelector('[data-motion-drag-item="' + id + '"]'),
        ) &&
          !visible(document.querySelector('[data-motion-drag-preview]')) &&
          !visible(document.querySelector('[data-motion-drag-slot] > div')))
      )
        blank++

      samples++
      frame = requestAnimationFrame(measure)
    }

    measure()

    return () => {
      cancelAnimationFrame(frame)

      return { blank, samples }
    }
  }, id)
}

test('键盘同列移动只提交一次，慢写不重读，重开后保留相同顺序', async ({
  page,
  baseURL,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })

  const jobs = await openBoard(page, baseURL)
  const updates = await watchWorkspaceChanges(page)
  const cards = page.locator('[data-stage-column=saved]').locator(item)
  const requests: string[] = []

  page.on('request', (r) => {
    if (r.url().includes('/rest/v1/') && r.method() !== 'OPTIONS')
      requests.push(new URL(r.url()).pathname)
  })

  let finish!: () => void

  const gate = new Promise<void>((resolve) => {
    finish = resolve
  })

  const write = page.waitForRequest((r) =>
    r.url().startsWith(api + 'move_tracker_job'),
  )

  await page.route(api + 'move_tracker_job*', async (r) => {
    await gate
    jobs[0].board_rank = '5000000000003584'

    await r.fulfill({ json: jobs[0] })
  })

  await cards.first().focus()
  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Escape')
  await expect(cards.first()).toBeFocused()
  await expect(page.locator(slot)).toHaveCount(0)

  const stop = await watchFrames(page, jobs[0].id)

  await page.keyboard.press('Space')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')

  expect((await write).postDataJSON()).toMatchObject({
    p_job_id: jobs[0].id,
    p_target: 'saved',
    p_patch: null,
    p_placement: {
      afterId: jobs[1].id,
      beforeId: jobs[2].id,
      expectedRank: jobs[0].board_rank,
    },
  })

  await expect(cards.nth(1)).toContainText('云杉')
  await expect(cards.nth(1)).toBeFocused()
  await expect(page.locator(slot)).toHaveCount(0)

  const done = page.waitForResponse((r) =>
    r.url().startsWith(api + 'move_tracker_job'),
  )

  finish()
  await done
  await expect(cards.nth(1)).toBeFocused()
  expect(requests).toEqual(['/rest/v1/rpc/move_tracker_job'])
  expect((await stop.evaluate((fn) => fn())).blank).toBe(0)
  expect(await updates()).toEqual([])

  await page.reload()
  await expect(cards.nth(1)).toContainText('云杉')
})

test('鼠标跨列先让位，再按乐观结果交接，慢写回执不重播或重新加载', async ({
  page,
  baseURL,
}) => {
  const jobs = await openBoard(page, baseURL)
  const owner = jobs[0].user_id
  const updates = await watchWorkspaceChanges(page)
  const first = page.locator(item).first()
  const target = page.locator('[data-motion-drop-container=assessment]')
  let reads = 0
  let details = 0
  let writes = 0
  let release!: () => void

  const gate = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route('https://p0.invalid/rest/v1/company?*', async (r) => {
    details++

    await r.fulfill({
      json: [
        {
          ...jobs[0],
          stage_details: [],
          interview_sub_stages: [],
          activities: [],
          job_submissions: [],
        },
      ],
    })
  })

  await page.route(api + 'move_tracker_job*', async (r) => {
    writes++

    const body = r.request().postDataJSON()

    await gate
    await r.fulfill({ json: { ...jobs[0], ...body.p_patch } })
  })

  page.on('request', (r) => {
    if (
      r.url().startsWith(api + 'get_tracker_job_page') &&
      r.method() !== 'OPTIONS'
    )
      reads++
  })

  await expect(first).toHaveCSS('opacity', '1')

  const from = (await first.boundingBox())!
  const to = (await target.boundingBox())!
  const stop = await watchFrames(page, jobs[0].id)

  await page.mouse.move(from.x + 75, from.y + 42)
  await page.mouse.down()
  await page.mouse.move(to.x + 80, to.y + 42, { steps: 14 })
  await expect(target.locator(slot)).toBeVisible()

  expect(
    Math.abs((await target.locator(slot).boundingBox())!.height - from.height),
  ).toBeLessThan(1)

  expect([writes, details, reads]).toEqual([0, 0, 0])

  const write = page.waitForRequest((r) =>
    r.url().startsWith(api + 'move_tracker_job'),
  )

  await page.mouse.up()

  expect((await write).postDataJSON()).toMatchObject({
    p_target: 'assessment',
    p_patch: { status: 'assessment' },
    p_placement: { source: 'saved' },
  })

  await expect(target.locator(item)).toContainText('云杉')
  await expect(page.locator(preview)).toHaveCount(0)
  await expect(target.locator(item)).toHaveCSS('opacity', '1')
  await expect(page.locator(slot)).toHaveCount(0)

  const done = page.waitForResponse((r) =>
    r.url().startsWith(api + 'move_tracker_job'),
  )

  release()
  await done
  await expect(page.locator(preview)).toHaveCount(0)
  await expect(target.locator(item)).toHaveCSS('opacity', '1')
  expect([writes, details, reads]).toEqual([1, 1, 0])

  const report = await stop.evaluate((fn) => fn())

  expect(report.samples).toBeGreaterThan(3)
  expect(report.blank).toBe(0)
  await expect.poll(updates).toEqual([{ owner, keys: ['jobs'] }])
})

test('保存失败只撤回这次换位，不刷新整板', async ({ page, baseURL }) => {
  await openBoard(page, baseURL)

  const cards = page.locator(item)

  const savedBoard = await page
    .getByRole('region', { name: '职位看板' })
    .elementHandle()

  let pages = 0

  page.on('request', (r) => {
    if (r.url().startsWith(api + 'get_tracker_job_page')) pages++
  })

  await page.route(api + 'move_tracker_job*', (r) =>
    r.fulfill({ status: 409, json: { message: 'tracker_board_conflict' } }),
  )

  await cards.first().focus()

  for (const key of ['Space', 'ArrowDown', 'Enter'])
    await page.keyboard.press(key)
  await expect(page.getByText('保存排序失败')).toBeVisible()
  await expect(cards.first()).toContainText('云杉')
  expect(await savedBoard!.evaluate((el) => el.isConnected)).toBe(true)
  expect(pages).toBe(0)
})

test('键盘移动到已投递直接落位，取消拖动不写，保存后可查看投递详情', async ({
  page,
  baseURL,
}) => {
  const jobs = await openBoard(page, baseURL)
  const dialog = page.getByRole('dialog', { name: '记录投递' })
  const moved = page.locator('[data-motion-drag-item="' + jobs[0].id + '"]')
  const writes: Record<string, unknown>[] = []

  await page.route(
    'https://p0.invalid/functions/v1/job-submissions*',
    async (route) => {
      const req = route.request()

      const form = await new Response(req.postData()!, {
        headers: { 'Content-Type': req.headers()['content-type'] },
      }).formData()

      const input = JSON.parse(String(form.get('input')))

      writes.push(input)

      await route.fulfill({
        json: {
          id: input.id,
          job_id: input.jobId,
          is_primary: true,
          material_kind: 'pending',
        },
      })
    },
  )

  await page.route('https://p0.invalid/rest/v1/company?*', (r) =>
    r.fulfill({
      json: [
        {
          ...jobs[0],
          status: 'applied',
          board_rank: '5000000000002048',
          stage_details: [],
          interview_sub_stages: [],
          activities: [],
          job_submissions: [{ is_primary: true }],
        },
      ],
    }),
  )

  await moved.focus()

  for (const key of ['Space', 'ArrowRight', 'Escape'])
    await page.keyboard.press(key)
  await expect(moved).toBeFocused()
  await expect(moved).toHaveAttribute('data-motion-drag-container-id', 'saved')
  expect(writes).toEqual([])

  for (const key of ['Space', 'ArrowRight', 'Enter'])
    await page.keyboard.press(key)

  await expect(moved).toHaveAttribute(
    'data-motion-drag-container-id',
    'applied',
  )

  await expect(dialog).toHaveCount(0)
  await expect(moved).toBeFocused()
  await expect.poll(() => writes.length).toBe(1)

  expect(writes).toHaveLength(1)

  expect(writes[0]).toMatchObject({
    jobId: jobs[0].id,
    action: 'record',
    materialKind: 'pending',
    submittedOn: null,
    channel: null,
    note: null,
    boardPlacement: {
      beforeId: jobs[4].id,
      afterId: null,
      source: 'saved',
      expectedRank: jobs[0].board_rank,
    },
  })

  await expect(
    page.locator('[data-stage-column=applied]').locator(item).first(),
  ).toContainText('云杉')

  await moved.click()
  await page.getByRole('button', { name: '已投递，当前阶段' }).click()
  await expect(page.getByLabel('投递详情').getByText('日期未知')).toBeVisible()
  await expect(page.getByText('投递渠道')).toBeVisible()
  await expect(dialog).toHaveCount(0)
})

test('触屏长按拖动后取消，原卡完整显示，无额外写入', async ({
  page,
  baseURL,
}) => {
  const client = await page.context().newCDPSession(page)

  await client.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  await openBoard(page, baseURL)

  const first = page.locator(item).first()
  const from = (await first.boundingBox())!

  const to = (await page
    .locator('[data-motion-drop-container=assessment]')
    .boundingBox())!

  let writes = 0

  page.on('request', (req) => {
    if (req.url().startsWith(api + 'move_tracker_job')) writes++
  })

  await client.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: from.x + 85, y: from.y + 45 }],
  })

  await expect(page.locator(preview)).toBeVisible()

  await client.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: to.x + 85, y: to.y + 63 }],
  })

  await expect(
    page.locator('[data-stage-column=assessment]').locator(slot),
  ).toBeVisible()

  await client.send('Input.dispatchTouchEvent', {
    type: 'touchCancel',
    touchPoints: [],
  })

  await expect(page.locator(preview)).toHaveCount(0)
  await expect(first).toContainText('云杉')
  await expect(first).toHaveCSS('opacity', '1')
  expect(writes).toBe(0)
})
