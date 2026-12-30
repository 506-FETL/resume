import {
  expect,
  test,
  type Locator,
  type Page,
} from '../../support/playwright/test'
import {
  openBoard,
  prepareMove,
  readBoardSubmission,
} from './tracker-board-data'
import { api } from './tracker-workspace-data'

const slot = '[data-motion-drag-slot]'
const projection = '[data-motion-drag-preview], [data-motion-drag-slot]'
const move = api + 'move_tracker_job'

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
    {
      p_target: 'assessment',
      p_placement: { source: 'saved', expectedWorkflowRevision: 0 },
    },
    {
      p_target: 'saved',
      p_placement: {
        source: 'assessment',
        expectedUpdatedAt: firstVersion,
        expectedWorkflowRevision: 1,
      },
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

test('拖到第四、第五列内保持静止，贴近右侧边缘才自动横滚', async ({
  page,
  baseURL,
}) => {
  await openBoard(page, baseURL)

  const board = page.getByRole('region', { name: '职位看板' })
  const target = page.locator('[data-motion-drop-container=screen]')
  const area = (await board.boundingBox())!
  const right = area.x + area.width
  const fourth = (await target.boundingBox())!
  const fifth = page.locator('[data-motion-drop-container=written]')
  const y = fourth.y + 180
  const scroll = () => board.evaluate((element) => element.scrollLeft)
  const left = await scroll()

  await startDrag(page, board.locator('[data-motion-drag-item]').first())
  await page.mouse.move(fourth.x + fourth.width / 2, y, { steps: 16 })
  await expect(target.locator(slot)).toBeVisible()
  expect(await scroll()).toBe(left)
  await page.mouse.move(right - 80, y, { steps: 8 })
  await frames(page, 12)
  expect(await scroll()).toBe(left)
  await expect(fifth.locator(slot)).toBeVisible()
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
      const { input, record } = await readBoardSubmission(route, 1)

      submissions.push(input)
      await route.fulfill({ json: record })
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
    {
      p_target: 'applied',
      p_placement: { source: 'assessment', expectedWorkflowRevision: 1 },
    },
  ])

  expect(submissions).toMatchObject([{ jobId: id }])
  expect(submissions[0]).not.toHaveProperty('boardPlacement')
  await expectSettled(page, card, 'applied')
})

async function dragBackBeforeSaved(page: Page, baseURL?: string) {
  const pending = await prepareMove(page, baseURL, 'read')
  const { card, reads } = pending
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

  return { ...pending, dialog, reopens }
}

test('已结束尚未读完就移到面试中，仍需确认恢复，取消不推进', async ({
  page,
  baseURL,
}) => {
  const { dialog, card, release, writes, reopens } = await dragBackBeforeSaved(
    page,
    baseURL,
  )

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

test('提前确认恢复时等待结束回执，按已结束的版本恢复到面试中', async ({
  page,
  baseURL,
}) => {
  const { dialog, card, id, firstVersion, release, writes, reopens } =
    await dragBackBeforeSaved(page, baseURL)

  const restored: unknown[] = []

  await page.route(api + 'reopen_tracker_job_at*', (route) => {
    restored.push(route.request().postDataJSON())

    return route.fulfill({
      json: {
        status: 'interview',
        workflow_revision: 2,
        archived: false,
        next_action: null,
        next_action_date: null,
        stage_details: [],
        interview_sub_stages: [],
        activities: [],
        updated_at: new Date(Date.parse(firstVersion) + 1000).toISOString(),
        board_rank: '5000000000001024',
      },
    })
  })

  await dialog.getByRole('button', { name: '恢复流程' }).click()
  await expect(dialog.getByRole('button', { name: /正在恢复/ })).toBeDisabled()
  expect(writes).toHaveLength(0)
  expect(reopens).toHaveLength(0)
  release()
  await expect(dialog).toHaveCount(0)
  await expectSettled(page, card, 'interview')
  expect(writes).toMatchObject([{ p_target: 'rejected' }])

  expect(restored).toMatchObject([
    {
      p_job_id: id,
      p_target: 'interview',
      p_placement: {
        source: 'rejected',
        expectedWorkflowRevision: 1,
        expectedArchived: false,
        expectedUpdatedAt: firstVersion,
      },
    },
  ])
})
