import { expect, test, type Locator, type Page } from '@playwright/test'
import { openBoard } from './tracker-board-data'
import { api } from './tracker-workspace-data'

const slot = '[data-motion-drag-slot]'
const projection = '[data-motion-drag-preview], [data-motion-drag-slot]'
const move = api + 'move_tracker_job'

async function prepareMove(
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
          job_submissions: submissions.length ? [{ is_primary: true }] : [],
        },
      ],
    })
  })

  await page.route(move + '*', async (route) => {
    const body = route.request().postDataJSON()

    writes.push(body)

    if (delay === 'write' && writes.length === 1) await gate

    Object.assign(job, body.p_patch, { updated_at: firstVersion })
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

async function moveColumns(
  page: Page,
  key: 'ArrowRight' | 'ArrowLeft',
  count = 2,
) {
  await page.keyboard.press('Space')

  for (let i = 0; i < count; i++) await page.keyboard.press(key)
  await page.keyboard.press('Enter')
}

async function expectSettled(page: Page, card: Locator, column: string) {
  await expect(card).toHaveAttribute('data-motion-drag-container-id', column)
  await expect(page.locator(projection)).toHaveCount(0)
  await expect(card).toBeVisible()
  await expect(card).toHaveCSS('opacity', '1')
}

async function startDrag(page: Page, card: Locator) {
  const from = (await card.boundingBox())!

  await page.mouse.move(from.x + 75, from.y + 42)
  await page.mouse.down()
}

async function frames(page: Page, count: number) {
  await page.evaluate(async (count) => {
    for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame)
  }, count)
}

test('鼠标远离占位松手，慢读期间已落位可操作，回执不重播', async ({
  page,
  baseURL,
}) => {
  const { card, reads, writes, release } = await prepareMove(
    page,
    baseURL,
    'read',
  )

  const target = page.locator('[data-motion-drop-container=assessment]')
  const to = (await target.boundingBox())!
  const y = to.y + 235

  await startDrag(page, card)
  await page.mouse.move(to.x + 90, y, { steps: 14 })
  await expect(target.locator(slot)).toBeVisible()

  expect(
    y - 42 - (await target.locator(slot).boundingBox())!.y,
  ).toBeGreaterThan(80)

  await page.mouse.up()

  await expect.poll(() => reads.detail).toBe(1)
  await expectSettled(page, card, 'assessment')
  await card.focus()
  await page.keyboard.press('Space')
  await expect(target.locator(slot)).toBeVisible()
  await page.keyboard.press('Escape')
  await expectSettled(page, card, 'assessment')
  await expect(card).toBeFocused()
  expect(writes).toHaveLength(0)

  const stop = await card.evaluateHandle((element, selector) => {
    let replayed = false

    const observer = new MutationObserver(() => {
      if (document.querySelector(selector)) replayed = true
    })

    observer.observe(document.body, { childList: true, subtree: true })

    return () => {
      observer.disconnect()

      return { connected: element.isConnected, replayed }
    }
  }, projection)

  const saved = page.waitForResponse((response) =>
    response.url().startsWith(move),
  )

  release()
  await (await saved).finished()
  await frames(page, 4)
  await expectSettled(page, card, 'assessment')
  await expect(card).toBeFocused()

  expect(await stop.evaluate((check) => check())).toEqual({
    connected: true,
    replayed: false,
  })

  expect(reads).toEqual({ detail: 1, page: 0 })
  expect(writes).toHaveLength(1)
})

test('同卡连移立即回到原列，第二次保存等待并使用第一次回执', async ({
  page,
  baseURL,
}) => {
  const { card, reads, writes, firstVersion, release } = await prepareMove(
    page,
    baseURL,
    'write',
  )

  await card.focus()
  await moveColumns(page, 'ArrowRight')
  await expect.poll(() => writes.length).toBe(1)
  await expectSettled(page, card, 'assessment')
  await expect(card).toBeFocused()
  await moveColumns(page, 'ArrowLeft')
  await expectSettled(page, card, 'saved')
  await expect(card).toBeFocused()
  expect(writes).toHaveLength(1)

  const saved = page.waitForResponse(
    (response) =>
      response.url().startsWith(move) &&
      response.request().postDataJSON()?.p_target === 'saved',
  )

  release()
  await (await saved).finished()
  await frames(page, 4)

  expect(writes).toMatchObject([
    { p_target: 'assessment', p_placement: { source: 'saved' } },
    {
      p_target: 'saved',
      p_placement: { source: 'assessment', expectedUpdatedAt: firstVersion },
    },
  ])

  expect(reads).toEqual({ detail: 1, page: 0 })
  await expectSettled(page, card, 'saved')
  await expect(card).toBeFocused()
})

for (const switchFocus of [false, true]) {
  test(`慢读失败回原位，${switchFocus ? '不抢其他卡片焦点' : '键盘回焦原卡'}`, async ({
    page,
    baseURL,
  }) => {
    const { card, otherCard, reads, writes, release } = await prepareMove(
      page,
      baseURL,
      'failed-read',
    )

    await card.focus()
    await moveColumns(page, 'ArrowRight')
    await expect.poll(() => reads.detail).toBe(1)
    await expectSettled(page, card, 'assessment')
    await expect(card).toBeFocused()

    if (switchFocus) await otherCard.focus()

    release()
    await expect(page.getByText('更新状态失败')).toBeVisible()
    await expectSettled(page, card, 'saved')
    await expect(card).toHaveAttribute('data-motion-drag-index', '0')
    await expect(switchFocus ? otherCard : card).toBeFocused()
    expect(writes).toHaveLength(0)
    expect(reads).toEqual({ detail: 1, page: 0 })
  })
}

test('拖到第四列内保持静止，贴近右侧边缘才自动横滚', async ({
  page,
  baseURL,
}) => {
  await openBoard(page, baseURL)

  const board = page.getByRole('region', { name: '职位看板' })
  const target = page.locator('[data-motion-drop-container=screen]')
  const area = (await board.boundingBox())!
  const right = area.x + area.width
  const y = (await target.boundingBox())!.y + 180
  const scroll = () => board.evaluate((element) => element.scrollLeft)
  const left = await scroll()

  await startDrag(page, board.locator('[data-motion-drag-item]').first())
  await page.mouse.move(right - 80, y, { steps: 16 })
  await frames(page, 12)
  expect(await scroll()).toBe(left)
  await expect(target.locator(slot)).toBeVisible()
  await page.mouse.move(right - 18, y)
  await expect.poll(scroll).toBeGreaterThan(left)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator(projection)).toHaveCount(0)
})

test('测评中尚未读完就拖回已投递，落位即时，先补记再按顺序保存', async ({
  page,
  baseURL,
}) => {
  const { card, id, reads, writes, submissions, release } = await prepareMove(
    page,
    baseURL,
    'read',
  )

  const dialog = page.getByRole('dialog', { name: '记录投递' })

  await page.route(
    'https://p0.invalid/functions/v1/job-submissions*',
    async (route) => {
      const request = route.request()

      const body = await new Response(request.postData(), {
        headers: { 'Content-Type': request.headers()['content-type'] },
      }).formData()

      const input = JSON.parse(String(body.get('input')))

      submissions.push(input)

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

  await card.focus()
  await moveColumns(page, 'ArrowRight')
  await expect.poll(() => reads.detail).toBe(1)
  await expectSettled(page, card, 'assessment')
  await moveColumns(page, 'ArrowLeft', 1)
  await expectSettled(page, card, 'applied')
  await expect(dialog).toHaveCount(0)
  await frames(page, 4)
  expect(writes).toHaveLength(0)
  expect(submissions).toHaveLength(0)

  const saved = page.waitForResponse(
    (response) =>
      response.url().startsWith(move) &&
      response.request().postDataJSON()?.p_target === 'applied',
  )

  release()
  await (await saved).finished()
  await frames(page, 4)

  expect(writes).toMatchObject([
    { p_target: 'assessment' },
    { p_target: 'applied', p_placement: { source: 'assessment' } },
  ])

  expect(submissions).toMatchObject([{ jobId: id }])
  expect(submissions[0]).not.toHaveProperty('boardPlacement')
  await expectSettled(page, card, 'applied')
})

test('已结束尚未读完就移到面试中，仍需确认恢复，取消不推进', async ({
  page,
  baseURL,
}) => {
  const { card, reads, writes, release } = await prepareMove(
    page,
    baseURL,
    'read',
  )

  const dialog = page.getByRole('dialog', { name: '恢复流程' })
  const reopens: string[] = []

  page.on('request', (request) => {
    if (request.url().startsWith(api + 'reopen_tracker_'))
      reopens.push(request.url())
  })

  await page.getByRole('button', { name: '定位阶段' }).click()
  await page.getByRole('menuitem', { name: /^已结束/ }).click()

  await expect(page.locator('[data-stage-column=rejected]')).toBeInViewport({
    ratio: 0.98,
  })

  await card.focus()
  await moveColumns(page, 'ArrowRight', 7)

  await page
    .getByRole('alertdialog', { name: /已结束/ })
    .getByRole('button', { name: '确认' })
    .click()

  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect.poll(() => reads.detail).toBe(1)
  await expectSettled(page, card, 'rejected')
  await card.focus()
  await moveColumns(page, 'ArrowLeft')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(dialog).toHaveCount(0)
  await expectSettled(page, card, 'rejected')
  expect(writes).toHaveLength(0)

  const saved = page.waitForResponse((response) =>
    response.url().startsWith(move),
  )

  release()
  await (await saved).finished()
  await frames(page, 4)
  expect(writes).toMatchObject([{ p_target: 'rejected' }])
  expect(reopens).toHaveLength(0)
  await expectSettled(page, card, 'rejected')
})
