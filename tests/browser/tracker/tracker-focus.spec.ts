import { expect, test, type Page } from '../../support/playwright/test'
import { ownerId } from '../../support/playwright/auth'
import { definition } from '../../support/playwright/template'
import { openBoard } from './tracker-board-data'

const root = 'https://p0.invalid/rest/v1/'

async function openBoundJob(page: Page, baseURL?: string) {
  const id = crypto.randomUUID()
  const reads: string[] = []

  page.on('request', (request) => {
    if (request.url().startsWith(root + 'resume_config?'))
      reads.push(request.method())
  })

  const jobs = await openBoard(page, baseURL, (rows) => {
    rows[0].resume_id = id
    rows[0].next_action = '检查投递材料'
    rows[0].next_action_date = '2026-12-24'
  })

  await page.route(root + 'job_submissions?*', (r) => r.fulfill({ json: [] }))

  await page.route(root + 'company?*', (r) => {
    const query = new URL(r.request().url()).searchParams
    const job = jobs.find((j) => query.get('id') === 'eq.' + j.id)

    if (query.get('select') === 'contacts')
      return r.fulfill({ json: { contacts: [] } })

    return r.fulfill({
      json: [
        {
          ...job,
          stage_details: [],
          interview_sub_stages: [],
          activities: [],
          job_submissions: [],
        },
      ],
    })
  })

  await page.route(root + 'resume_config?*', (r) => {
    const query = new URL(r.request().url()).searchParams

    expect(query.get('resume_id')).toBe('eq.' + id)
    expect(query.get('user_id')).toBe('eq.' + ownerId)

    return r.fulfill({
      json: [
        {
          display_name: '前端开发 · 校招版',
          updated_at: '2026-12-17T00:00:00Z',
          type: 'default',
          template_binding: {
            source: 'official',
            templateId: definition.templateId,
            templateVersion: definition.version,
          },
          basics: { name: '陈同学' },
          self_evaluation: {
            content: '<p>负责前端基础组件和自动化测试。</p>'.repeat(90),
          },
        },
      ],
    })
  })

  const detail = page.getByRole('region', { name: '职位详情' })

  const ready = detail.locator(
    '[data-resume-document][data-pagination-status="ready"] [data-resume-page]',
  )

  await page.getByRole('button', { name: '查看 云杉 产品工程师' }).click()
  await detail.getByRole('tab', { name: '跟进动态' }).click()
  await expect(detail.getByText('检查投递材料')).toBeVisible()

  return { reads, detail, ready }
}

test('看板、窄栏都不下载简历，列表宽详情只展示已绑定简历的第一页并复用预览', async ({
  page,
  baseURL,
}) => {
  const { reads, detail, ready } = await openBoundJob(page, baseURL)

  await expect(page.locator('[data-slot=breadcrumb] a')).toHaveText('工作台')

  await expect(page.locator('[data-slot=breadcrumb-page]')).toHaveText(
    '求职跟进',
  )

  await expect(page.locator('[data-route-viewport] h1')).toHaveText('求职跟进')
  await expect(detail.getByText('准备中的简历')).not.toBeVisible()
  expect(reads).toEqual([])

  await page.getByLabel('切换到列表视图').click()
  await expect(detail.getByText('前端开发 · 校招版')).toBeVisible()
  await expect(ready).toHaveCount(1)
  await expect(ready).toContainText('陈同学')
  expect(reads).toEqual(['GET'])
  await detail.getByRole('button', { name: '预览简历' }).click()

  await expect(
    detail.getByRole('tab', { name: '联系人与简历' }),
  ).toHaveAttribute('aria-selected', 'true')

  await expect.poll(() => ready.count()).toBeGreaterThan(1)
  expect(reads).toEqual(['GET'])
})

test('列表详情的滚动条与关闭按钮、页签和简历区保持间距', async ({
  page,
  baseURL,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })

  const { detail, ready } = await openBoundJob(page, baseURL)

  await page.setViewportSize({ width: 1640, height: 650 })
  await page.getByLabel('切换到列表视图').click()
  await expect(ready).toHaveCount(1)

  const content = detail.locator('[data-slot=detail-content]')

  const edge = await content.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    const target = document.elementFromPoint(rect.right - 2, rect.top + 12)

    return {
      x: rect.left + el.clientWidth,
      visible: el.contains(target),
      scrollable: el.scrollHeight > el.clientHeight,
    }
  })

  expect(edge.scrollable).toBe(true)
  expect(edge.visible).toBe(true)

  for (const part of [
    detail.getByRole('button', { name: '关闭详情' }),
    detail.getByRole('tablist').first(),
    detail.getByRole('heading', { name: '准备中的简历' }).locator('..'),
  ]) {
    const right = await part.evaluate((el) => el.getBoundingClientRect().right)

    expect(edge.x - right).toBeGreaterThanOrEqual(16)
  }
})

test('简历预览失败时仍可跟进，在侧栏重试后恢复第一页', async ({
  page,
  baseURL,
}) => {
  const { reads, detail, ready } = await openBoundJob(page, baseURL)

  await page.route(
    root + 'resume_config?*',
    (route) => route.fulfill({ json: [] }),
    { times: 1 },
  )

  await page.getByLabel('切换到列表视图').click()

  const retry = detail.getByRole('button', { name: '重试预览' })

  await expect(retry).toBeVisible()

  await expect(
    detail.getByRole('button', { name: '编辑跟进安排' }),
  ).toBeEnabled()

  await retry.click()
  await expect(ready).toHaveCount(1)
  await expect(retry).toHaveCount(0)
  expect(reads).toEqual(['GET', 'GET'])
})
