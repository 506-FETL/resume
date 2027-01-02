import { test, expect } from '../../support/playwright/test'
import { setupNetwork } from '../../support/playwright/network'
import { ownerId, signIn } from '../../support/playwright/auth'
import { api, visit } from './tracker-workspace-data'

test.beforeEach(async ({ page, baseURL }) => {
  await setupNetwork(page, baseURL)
  await signIn(page)
})

test('跟进按日期排列，翻页后可打开详情并回到原来的事项', async ({ page }) => {
  await visit(page)

  const agenda = page.getByRole('region', { name: '跟进安排' })
  const tasks = agenda.getByRole('button').filter({ hasText: /今天|逾期|月/ })

  await expect(tasks).toHaveText([
    /逾期.*询问进度/,
    /今天.*确认二面时间/,
    /整理作品集/,
  ])

  await agenda.getByRole('button', { name: '下一组跟进安排' }).click()
  await expect(agenda.getByText('按时提交在线测评')).toBeVisible()
  await expect(agenda).not.toContainText('不再提醒')
  await agenda.getByRole('button', { name: '上一组跟进安排' }).click()

  const item = agenda.getByRole('button', { name: /确认二面时间/ })

  await item.focus()
  await item.press('Enter')
  await expect(page.getByRole('dialog')).toContainText('山谷笔记')
  await page.keyboard.press('Escape')
  await expect(item).toBeFocused()
})

test('投递失败保留表单，可原位修改后重试', async ({ page }) => {
  const attempts: string[] = []
  let recorded: { id: string; jobId: string; channel: string } | undefined

  await page.route('**/rest/v1/job_submissions?*', (route) =>
    route.fulfill({
      json: recorded
        ? [
            {
              id: recorded.id,
              job_id: recorded.jobId,
              user_id: ownerId,
              channel: recorded.channel,
              material_kind: 'pending',
            },
          ]
        : [],
    }),
  )

  await page.route('**/rest/v1/company?*', (route) =>
    recorded
      ? route.fulfill({
          json: [
            {
              status: 'applied',
              workflow_revision: 1,
              activities: [],
              stage_details: [],
              interview_sub_stages: [],
              job_submissions: { id: recorded.id },
            },
          ],
        })
      : route.fallback(),
  )

  await page.route('**/functions/v1/job-submissions*', async (route) => {
    const request = route.request()

    const input = request.postDataJSON()

    expect(request.headers()['content-type']).toContain('application/json')
    attempts.push(input.id)

    if (attempts.length === 1)
      return route.fulfill({ status: 503, json: { error: '服务暂时不可用' } })

    recorded = input

    return route.fulfill({
      json: {
        id: input.id,
        job_id: input.jobId,
        user_id: ownerId,
        channel: input.channel,
        material_kind: 'pending',
      },
    })
  })

  await visit(page)

  await page
    .getByRole('region', { name: '跟进安排' })
    .getByRole('button', { name: /询问进度/ })
    .click()

  await page.getByRole('tab', { name: '阶段详情' }).click()

  const open = page.getByRole('button', { name: '记录投递', exact: true })
  const dialog = page.getByRole('dialog', { name: '记录投递' })
  const channel = dialog.getByLabel(/投递渠道/)
  const submit = dialog.getByRole('button', { name: '确认已投递' })

  await open.click()
  await channel.fill('内推')
  await submit.click()
  await expect(dialog).toContainText('服务暂时不可用')
  await expect(channel).toHaveValue('内推')
  await channel.fill('官网申请')
  await submit.click()
  await expect(dialog).toBeHidden()

  await expect(page.getByRole('region', { name: '投递详情' })).toContainText(
    '官网申请',
  )

  expect(attempts[0]).toBeTruthy()
  expect(attempts).toEqual([attempts[0], attempts[0]])
})

test('窄屏更正原件失败可直接重试，上传的文件字节不变', async ({ page }) => {
  const id = crypto.randomUUID()
  let attempts = 0

  await page.route('**/rest/v1/job_submissions?*', (route) => {
    const params = new URL(route.request().url()).searchParams

    return route.fulfill({
      json: [
        {
          id,
          job_id: params.get('job_id')?.slice(3),
          user_id: ownerId,
          material_kind: 'file',
          file_name: '旧原件.pdf',
          file_mime: 'application/pdf',
          supplemented_at: null,
        },
      ],
    })
  })

  await page.route('**/functions/v1/job-submissions*', async (route) => {
    const request = route.request()

    const form = await new Response(new Uint8Array(request.postDataBuffer()!), {
      headers: request.headers(),
    }).formData()

    const input = JSON.parse(String(form.get('input')))

    expect(input).toMatchObject({
      action: 'correct-material',
      id,
    })

    expect((form.get('file') as File).name).toBe('新原件.pdf')
    attempts++

    if (attempts === 1)
      return route.fulfill({ status: 503, json: { error: '暂时不可用' } })

    return route.fulfill({
      json: {
        id,
        job_id: input.jobId,
        user_id: ownerId,
        material_kind: 'file',
        file_name: '新原件.pdf',
        file_mime: 'application/pdf',
        supplemented_at: new Date().toISOString(),
      },
    })
  })

  await visit(page, 390)

  // WebKit 的路由拦截结果省略文件字节，直接读取交给 fetch 的两份原件。
  const uploads = await page.evaluateHandle(() => {
    const files: File[] = []
    const send = window.fetch

    window.fetch = (input, init) => {
      const file = init?.body instanceof FormData && init.body.get('file')

      if (file instanceof File) files.push(file)

      return send(input, init)
    }

    return files
  })

  await page
    .getByRole('region', { name: '跟进安排' })
    .getByRole('button', { name: /询问进度/ })
    .click()

  await page.getByRole('tab', { name: '阶段详情' }).click()
  await page.getByRole('button', { name: '投递原件操作' }).click()
  await page.getByRole('menuitem', { name: '更正原件' }).click()

  const dialog = page.getByRole('dialog', { name: '更正原件' })

  await dialog.getByRole('combobox', { name: /原件来源/ }).click()
  await page.getByRole('option', { name: '上传原件' }).click()

  const bytes = Buffer.from([
    0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0, 0xff, 0x80,
  ])

  await dialog.locator('input[type=file]').setInputFiles({
    name: '新原件.pdf',
    mimeType: 'application/pdf',
    buffer: bytes,
  })

  await dialog.getByRole('button', { name: '保存更正' }).click()
  await expect(dialog).toContainText('暂时不可用')
  await dialog.getByRole('button', { name: '保存更正' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText('新原件.pdf')).toBeVisible()
  expect(attempts).toBe(2)

  expect(
    await uploads.evaluate((files) =>
      Promise.all(
        files.map(async (file) =>
          Array.from(new Uint8Array(await file.arrayBuffer())),
        ),
      ),
    ),
  ).toEqual([[...bytes], [...bytes]])
})

test('看板按列翻动，拖到录用需确认，取消回焦，结束列可反向收起', async ({
  page,
}) => {
  await visit(page)

  const stage = (name: string) =>
    page.locator('[data-stage-column="' + name + '"]')

  await expect(stage('screen')).toBeInViewport({ ratio: 0.98 })
  await expect(stage('interview')).not.toBeInViewport()
  await page.getByRole('button', { name: '查看后面的阶段' }).click()
  await expect(stage('offer')).toBeInViewport({ ratio: 0.98 })

  const card = stage('interview').locator('[data-motion-drag-item]')

  const from = await card
    .getByRole('button', { name: /查看 山谷/ })
    .boundingBox()

  const to = await stage('offer').getByRole('list').boundingBox()

  if (!from || !to) throw new Error('未找到卡片或目标阶段')

  await page.mouse.move(from.x + 25, from.y + 10)
  await page.mouse.down()
  await page.mouse.move(to.x + 45, to.y + 32, { steps: 18 })
  await page.mouse.up()

  const dialog = page.getByRole('alertdialog')

  await expect(dialog).toContainText('已录用')
  await expect(dialog.getByRole('button', { name: '取消' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(card).toBeFocused()

  const expand = page.getByRole('button', { name: /展开已结束/ })

  await expand.click()
  await expect(stage('rejected')).toBeInViewport({ ratio: 0.98 })

  const close = page.getByRole('button', { name: '收起已结束' })

  await expect(close).toBeFocused()
  await close.press('Enter')
  await expect(expand).toBeFocused()
})

test('单条面试职位直接可见，无安排保留日历，列表分组和批量可退出', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await visit(page, 1190, 'single')

  await expect(
    page.getByRole('button', { name: /查看 山谷笔记/ }),
  ).toBeInViewport()

  await expect(page.getByRole('region', { name: '跟进安排' })).toContainText(
    '暂无跟进安排',
  )

  await page.getByLabel('切换到列表视图').click()

  const group = page.getByRole('button', { name: '按公司分组' })

  await group.click()
  await expect(group).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText(/1 个进行中/)).toBeVisible()
  await group.click()
  await page.getByRole('button', { name: '批量管理' }).click()

  const select = page.getByRole('checkbox', { name: /选择 山谷笔记/ })

  await select.click()
  await expect(select).toBeChecked()

  await page
    .getByRole('button', { name: '退出批量管理', exact: true })
    .first()
    .click()

  await expect(select).toHaveCount(0)
})

test('窄屏沿用列表，日程每次显示一项，恢复桌面后仍为看板', async ({ page }) => {
  await visit(page, 320)

  const agenda = page.getByRole('region', { name: '跟进安排' })

  await expect(agenda.getByText('询问进度')).toBeVisible()
  await expect(agenda.getByText('确认二面时间')).toHaveCount(0)
  await agenda.getByRole('button', { name: '下一组跟进安排' }).click()
  await expect(agenda.getByText('确认二面时间')).toBeVisible()
  await expect(page.getByLabel('切换到看板视图')).toHaveCount(0)

  for (const width of [320, 390, 767]) {
    await page.setViewportSize({ width, height: 844 })

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)
  }

  await page.getByRole('tab', { name: /待跟进/ }).click()
  await expect(page.getByText('远山', { exact: true })).toHaveCount(0)
  await page.setViewportSize({ width: 1440, height: 920 })

  const board = page.getByRole('region', { name: '职位看板' })

  await expect(board.getByText('远山')).toBeVisible()

  await expect(board.locator('[data-stage-column=applied]')).toHaveAttribute(
    'aria-current',
    'true',
  )
})

test('统计重试后可定位待跟进，保留其他日程和职位', async ({ page }) => {
  let unavailable = true

  await visit(page, 1440, 'mixed', () => unavailable)

  const retry = page.getByRole('button', { name: '重试统计' })

  await expect(retry).toBeVisible()

  await expect(
    page.getByRole('button', { name: /查看 小满工作室/ }),
  ).toBeInViewport()

  unavailable = false
  await retry.click()
  await expect(retry).toHaveCount(0)
  await page.getByRole('button', { name: /待跟进：2 个职位/ }).click()

  const agenda = page.getByRole('region', { name: '跟进安排' })

  await expect(agenda.getByText('确认二面时间')).toBeVisible()
  await expect(agenda.getByText('询问进度')).toBeVisible()
  await expect(agenda.getByText('整理作品集')).toBeVisible()

  await expect(page.locator('[data-stage-column=applied]')).toHaveAttribute(
    'aria-current',
    'true',
  )

  await expect(page.getByRole('button', { name: /查看 远山/ })).toHaveCount(1)
})

test('仅剩录用与结束职位时，日程显示空态，空阶段仍可定位', async ({ page }) => {
  await visit(page, 1640, 'finished')

  const agenda = page.getByRole('region', { name: '跟进安排' })
  const board = page.getByRole('region', { name: '职位看板' })

  await expect(agenda).toContainText('暂无跟进安排')
  await expect(agenda.getByRole('button')).toHaveCount(0)

  const select = async (label: string, status: string) => {
    await page
      .getByRole('button', { name: new RegExp('^' + label + '：') })
      .click()

    const column = board.locator('[data-stage-column="' + status + '"]')

    await expect(board.getByText('远山')).toHaveCount(1)

    await expect(
      page.getByRole('button', { name: '展开已结束，2 个职位' }),
    ).toBeVisible()

    await expect(column).toHaveAttribute('aria-current', 'true')
    await expect(column).toBeInViewport({ ratio: 0.98 })

    await expect(
      board.locator('[aria-current=true][data-stage-column]'),
    ).toHaveCount(1)
  }

  await select('已投递', 'applied')
  await select('面试中', 'interview')
  await select('已录用', 'offer')
  await page.getByRole('button', { name: /待跟进：0 个职位/ }).click()
  await expect(agenda).toContainText('暂无待跟进的职位')
  await expect(board).toBeVisible()
  await page.getByRole('button', { name: '全部阶段' }).click()
  await page.getByRole('menuitemradio', { name: /笔试中/ }).click()

  await expect(board.locator('[data-stage-column="written"]')).toHaveAttribute(
    'aria-current',
    'true',
  )

  await page.getByRole('button', { name: /已录用：1 个职位/ }).click()

  await expect(board.locator('[data-stage-column=offer]')).toHaveAttribute(
    'aria-current',
    'true',
  )

  await expect(
    page.getByRole('button', { name: '笔试中', exact: true }),
  ).toBeVisible()

  await expect(board.getByText('远山')).toHaveCount(0)

  await page.getByLabel('切换到列表视图').click()
  await expect(page.getByText('没有找到匹配的职位')).toBeVisible()
})

test('已结束收起后，已录用完整停在看板右侧', async ({ page }) => {
  await visit(page, 1640, 'finished')

  const board = page.getByRole('region', { name: '职位看板' })
  const offer = board.locator('[data-stage-column=offer]')
  const open = page.getByRole('button', { name: /展开已结束/ })
  const close = page.getByRole('button', { name: '收起已结束' })

  for (const width of [1640, 1376, 1300, 1092, 810]) {
    await page.setViewportSize({ width, height: 850 })
    await open.click()

    await expect(board.locator('[data-stage-column=rejected]')).toBeInViewport({
      ratio: 0.98,
    })

    await close.click()
    await expect(open).toBeFocused()

    await expect
      .poll(() =>
        offer.evaluate((el) => {
          const viewport = el.closest('[role=region]')!

          return Math.abs(
            el.getBoundingClientRect().right -
              viewport.getBoundingClientRect().right,
          )
        }),
      )
      .toBeLessThan(1.5)

    await expect(offer).toBeInViewport({ ratio: 0.98 })

    await expect(
      page.getByRole('button', { name: '查看后面的阶段' }),
    ).toBeDisabled()
  }
})

test('看板快捷定位保留卡片和选择，列表仍按条件筛选', async ({ page }) => {
  await visit(page)

  const board = page.getByRole('region', { name: '职位看板' })
  const offer = board.locator('[data-stage-column=offer]')
  const interview = page.getByRole('button', { name: /面试中：1 个职位/ })
  const locate = page.getByRole('button', { name: /已录用：1 个职位/ })

  await expect(board.getByText('小满工作室')).toBeVisible()

  const queries: string[] = []

  page.on('request', (r) => {
    if (r.url().startsWith(api + 'get_tracker_job_')) queries.push(r.url())
  })

  await page.getByRole('button', { name: '批量管理' }).click()

  const check = page.getByRole('checkbox', { name: /选择 小满工作室/ })

  await check.click()
  await locate.click()
  await expect(offer).toBeInViewport({ ratio: 0.98 })
  await expect(check).toBeChecked()
  await page.getByRole('button', { name: '查看前面的阶段' }).click()
  await expect(offer).not.toBeInViewport()
  await locate.click()
  await expect(offer).toBeInViewport({ ratio: 0.98 })
  await expect(board.getByText('山谷笔记')).toHaveCount(1)
  await page.getByRole('button', { name: /全部职位：/ }).click()
  await expect(board.locator('[aria-current=true]')).toHaveCount(0)
  expect(queries).toEqual([])

  await page
    .getByRole('button', { name: '退出批量管理', exact: true })
    .first()
    .click()

  await page.getByLabel('切换到列表视图').click()
  await interview.click()
  await expect(page.getByText('山谷笔记', { exact: true }).last()).toBeVisible()
  await expect(page.getByText('小满工作室', { exact: true })).toHaveCount(0)
  await page.getByLabel('切换到看板视图').click()
  await expect(board.getByText('小满工作室')).toHaveCount(1)

  await expect(board.locator('[data-stage-column=interview]')).toHaveAttribute(
    'aria-current',
    'true',
  )
})

for (const width of [390, 1440]) {
  test('职位确认框退出时保留职位和目标阶段 · ' + width, async ({ page }) => {
    await visit(page, width)

    if (width > 500) await page.getByLabel('切换到列表视图').click()

    const dialog = page.getByRole('alertdialog')

    const trigger = page.getByRole('button', { name: /更多操作/ }).first()

    for (const action of ['结束流程', '删除职位']) {
      await trigger.click()

      await page
        .getByRole('menuitem', { name: action, exact: true })
        .click({ timeout: 5000 })

      await expect(dialog.getByRole('button', { name: action })).toBeVisible()
      await expect(dialog).toContainText('山谷笔记')

      const before = await dialog.textContent()

      const exiting = await dialog.evaluateHandle((element) => {
        const record = { text: '' }

        const observer = new MutationObserver(() => {
          if (element.dataset.state === 'closed') {
            record.text = element.textContent ?? ''
            observer.disconnect()
          }
        })

        observer.observe(element, {
          attributes: true,
          attributeFilter: ['data-state'],
        })

        return record
      })

      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      expect(await exiting.evaluate((record) => record.text)).toBe(before)
      await exiting.dispose()
      await expect(trigger).toBeFocused()
    }

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await trigger.press('Enter')
    await page.getByRole('menuitem', { name: '删除职位' }).click()

    const cancel = dialog.getByRole('button', { name: '取消' })

    await expect(cancel).toBeFocused()
    await cancel.click()
    await expect(trigger).toBeFocused()
  })
}

test('填写职位描述后标明个人连接的接收方和费用', async ({ page }) => {
  await page.route('**/rest/v1/ai_connections*', (route) =>
    route.fulfill({
      json: [
        {
          active: true,
          base_url: 'https://jobs.example.org/v1',
          name: '个人服务',
        },
      ],
    }),
  )

  await visit(page)
  await page.getByRole('button', { name: '新增职位' }).click()

  const dialog = page.getByRole('dialog')

  await dialog.locator('textarea').first().fill('汽车制造行业招聘数据分析师')
  await expect(dialog).toContainText('jobs.example.org')
  await expect(dialog).toContainText('由服务商计费')
})
