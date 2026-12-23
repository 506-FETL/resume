import { expect, test, type Page } from '@playwright/test'
import { ownerId } from './page'
import { openBoard } from './tracker-board-data'
import { api } from './tracker-workspace-data'

const salary = '22.5K–35K · 14 薪 + 期权'
const link = 'https://jobs.example.com/product'

async function prepareEditor(page: Page, baseURL?: string) {
  const jobs = await openBoard(page, baseURL, (rows) => {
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

  await page.route('https://p0.invalid/rest/v1/company?*', (route) => {
    const request = route.request()
    const query = new URL(request.url()).searchParams
    const job = jobs.find((row) => query.get('id') === 'eq.' + row.id)

    if (!job || query.get('user_id') !== 'eq.' + ownerId) return route.abort()

    if (request.method() === 'PATCH') {
      const patch = request.postDataJSON()
      const { jd_text, source, ...summary } = patch
      const updated_at = new Date().toISOString()

      writes.push({ id: job.id, patch })
      Object.assign(job, summary, { updated_at })

      if (jd_text !== undefined)
        Object.assign(description, { jd_text, jd_updated_at: updated_at })
      if (source !== undefined) description.source = source

      return route.fulfill({ json: { ...patch, updated_at, ...description } })
    }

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

test('列表编辑回填职位，保存只更新所选记录，刷新后仍保留完整月薪', async ({
  page,
  baseURL,
}) => {
  const { detail, form, target, writes } = await prepareEditor(page, baseURL)
  const list = page.getByRole('table', { name: '职位列表' })
  const edit = detail.getByRole('button', { name: '编辑职位信息' })

  const open = async (position: string) => {
    await page.getByLabel('切换到列表视图').click()
    await list.getByRole('button', { name: '查看 木棉 ' + position }).click()
    await expect(detail).toContainText('木棉')
    await edit.click()
    await expect(form.getByLabel('职位名称')).toHaveValue(position)
    await expect(form.getByLabel('公司名称')).toHaveValue('木棉')
    await expect(form.getByLabel('月薪')).toHaveValue(salary)
  }

  await open('产品工程师')
  await expect(form.getByLabel('工作地点')).toHaveValue('杭州')
  await expect(form.getByLabel('职位描述')).toHaveValue('维护产品设计系统')
  await expect(form.getByLabel('批次')).toHaveValue('秋招')
  await expect(form.getByLabel('来源')).toHaveValue('校招官网')
  await expect(form.getByLabel('链接')).toHaveValue(link)

  const patch = {
    position: '设计系统工程师',
    location: '上海',
    jd_text: '维护组件库和设计文档',
    recruitment_batch: '春招',
    source: '内推',
    job_url: 'https://jobs.example.com/design',
  }

  await form.getByLabel('职位名称').fill(patch.position)
  await form.getByLabel('职位名称').press('Tab')
  await form.getByLabel('工作地点').fill(patch.location)
  await form.getByLabel('工作地点').press('Tab')
  await form.getByLabel('职位描述').fill(patch.jd_text)
  await form.getByLabel('批次').fill(patch.recruitment_batch)
  await form.getByLabel('来源').fill(patch.source)
  await form.getByLabel('链接').fill(patch.job_url)
  await form.getByRole('button', { name: '保存', exact: true }).click()
  await expect(form).toHaveCount(0)
  await expect(edit).toBeFocused()
  await expect(detail).toContainText(patch.position)
  await expect(list.getByRole('button', { name: /^查看 / })).toHaveCount(5)
  expect(writes).toEqual([{ id: target.id, patch }])

  await page.reload()
  await open(patch.position)
  await expect(form.getByLabel('工作地点')).toHaveValue(patch.location)
  await expect(form.getByLabel('职位描述')).toHaveValue(patch.jd_text)
  await expect(form.getByLabel('批次')).toHaveValue(patch.recruitment_batch)
  await expect(form.getByLabel('来源')).toHaveValue(patch.source)
  await expect(form.getByLabel('链接')).toHaveValue(patch.job_url)
})

test('看板窄栏取消编辑或按 Esc 都放弃修改并回焦详情菜单', async ({
  page,
  baseURL,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })

  const { detail, form, writes } = await prepareEditor(page, baseURL)
  const more = detail.getByRole('button', { name: '更多操作' })
  const description = form.getByLabel('职位描述')

  await page.setViewportSize({ width: 1190, height: 720 })
  await page.getByRole('button', { name: '查看 木棉 产品工程师' }).click()

  for (const action of ['取消', 'Escape']) {
    await more.press('Enter')
    await page.getByRole('menuitem', { name: '编辑信息' }).press('Enter')
    await expect(description).toHaveValue('维护产品设计系统')
    expect((await form.boundingBox())!.width).toBeLessThanOrEqual(501)
    await description.fill('未保存的修改')

    await expect(
      form.getByRole('button', { name: '保存', exact: true }),
    ).toBeInViewport()

    if (action === '取消')
      await form.getByRole('button', { name: '取消', exact: true }).click()
    else await page.keyboard.press('Escape')

    await expect(form).toHaveCount(0)
    await expect(detail).toContainText('木棉')
    await expect(more).toBeFocused()
    expect(writes).toEqual([])
  }
})

test('职位描述加载失败可原地重试，从描述进入编辑时取消后返回原入口', async ({
  page,
  baseURL,
}) => {
  const { detail, form, writes } = await prepareEditor(page, baseURL)
  const edit = detail.getByRole('button', { name: '编辑职位信息' })

  await page.getByLabel('切换到列表视图').click()
  await page.getByRole('button', { name: '查看 木棉 产品工程师' }).click()

  await page.route(
    (url) =>
      url.pathname.endsWith('/company') &&
      Boolean(url.searchParams.get('select')?.includes('jd_text')),
    (route) => route.fulfill({ status: 400, json: { message: '读取失败' } }),
    { times: 1 },
  )

  await edit.click()

  const alert = detail.getByRole('alert')

  await expect(alert).toContainText('加载失败')
  await expect(form).toHaveCount(0)
  await alert.getByRole('button', { name: '重试' }).click()
  await expect(form.getByLabel('职位描述')).toHaveValue('维护产品设计系统')
  await form.getByRole('button', { name: '取消' }).click()
  await expect(edit).toBeFocused()

  await detail.getByRole('tab', { name: '职位描述' }).click()

  const editDescription = detail.getByRole('button', { name: '编辑描述' })

  await editDescription.click()
  await expect(form.getByLabel('职位描述')).toHaveValue('维护产品设计系统')
  await form.getByRole('button', { name: '取消' }).click()
  await expect(editDescription).toBeFocused()
  expect(writes).toEqual([])
})

test('手机抽屉滚动到薪资时仍可取消，返回详情菜单并保留原值', async ({
  page,
  baseURL,
}) => {
  const { form, writes } = await prepareEditor(page, baseURL)

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByLabel('切换到看板视图')).toHaveCount(0)
  await page.getByRole('button', { name: '查看 木棉 产品工程师' }).click()

  const more = page
    .getByRole('dialog')
    .getByRole('button', { name: '更多操作', exact: true })

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 740 })
    await more.click()
    await page.getByRole('menuitem', { name: '编辑信息' }).click()

    const input = form.getByLabel('薪资范围')

    await expect(input).toHaveValue(salary)
    await input.fill('面议')

    const cancel = form.getByRole('button', { name: '取消', exact: true })

    await expect(cancel).toBeInViewport()
    await cancel.click()
    await expect(more).toBeFocused()
    expect(writes).toEqual([])
  }
})

test('编辑表单下载期间可取消，重新打开后下载失败可以原地重试', async ({
  page,
  baseURL,
}) => {
  const { detail, form, writes } = await prepareEditor(page, baseURL)
  const edit = detail.getByRole('button', { name: '编辑职位信息' })
  let release!: () => void

  const waiting = new Promise<void>((resolve) => {
    release = resolve
  })

  const moduleUrl = /\/drawer\/edit-form\/index\.tsx(?:\?|$)/

  await page.route(
    moduleUrl,
    async (route) => {
      await waiting
      await route.fulfill({ status: 503, body: 'Unavailable' })
    },
    { times: 1 },
  )

  await page.getByLabel('切换到列表视图').click()
  await page.getByRole('button', { name: '查看 木棉 产品工程师' }).click()
  await detail.getByRole('tab', { name: '职位描述' }).click()
  await expect(detail).toContainText('维护产品设计系统')

  const requested = page.waitForRequest(moduleUrl)

  try {
    await edit.click()
    await requested
    await detail.getByRole('button', { name: '取消', exact: true }).click()
    await expect(edit).toBeFocused()
    await edit.click()

    await expect(
      detail.getByRole('button', { name: '取消', exact: true }),
    ).toBeVisible()
  } finally {
    release()
  }

  await expect(detail.getByText('暂时无法加载职位编辑表单')).toBeVisible()
  await detail.getByRole('button', { name: '重试', exact: true }).click()
  await expect(form.getByLabel('职位名称')).toBeFocused()
  await expect(form.getByLabel('职位描述')).toHaveValue('维护产品设计系统')
  expect(writes).toEqual([])
})
