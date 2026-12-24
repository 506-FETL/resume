import { expect, test } from '../../support/playwright/test'
import { setupNetwork } from '../../support/playwright/network'
import { signIn } from '../../support/playwright/auth'
import { waitForAssistant } from '../fixtures/assistant/actions'
import { resumeId, serveCloudResume } from '../fixtures/cloud'
import { expectHistoryMotion } from './history-motion'

const rest = 'https://p0.invalid/rest/v1'

const names = [
  '初稿',
  '项目补充',
  '精简版',
  '设计岗投递版',
  '面试补充版',
  '一次非常长的版本名称，用于不同公司的投递记录和面试准备，包含最新版项目说明',
]

test('时间轴快速切换，错误可重试，比较和编辑对应所选存档', async ({
  page,
  baseURL,
}) => {
  await setupNetwork(page, baseURL)
  await signIn(page)
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/tests/browser/fixtures/assistant/assistant.html')
  await waitForAssistant(page)

  const cloud = await serveCloudResume(page)
  const snapshot = await page.evaluate(() => window.assistant.snapshot(''))

  const items = names
    .map((version_name, i) => ({
      id: i + 1,
      version_no: i + 1,
      version_name,
      status: 'frozen',
      source_type: 'manual',
      resume_id: resumeId,
      company_id: null,
      submitted_at: null,
      updated_at: `2026-12-${10 + i}T10:42:30Z`,
      created_at: `2026-12-${10 + i}T10:42:30Z`,
      milestone_name: i === 3 ? '正式投递' : null,
      tags: i === 3 ? ['产品设计'] : [],
      description:
        i === 3
          ? '把协作编辑器放在项目经历首位，补充了从用户访谈到方案落地的过程。'
          : null,
      content_hash: 'test' + i,
    }))
    .reverse()

  const updates: number[] = []
  const reads: number[] = []
  let fail = true
  let releaseSlow!: () => void

  const slow = new Promise<void>((resolve) => {
    releaseSlow = resolve
  })

  await page.route(rest + '/rpc/get_app_github_stars', (r) =>
    r.fulfill({ json: null }),
  )

  await page.route(rest + '/official_resume_template_catalog?*', (route) => {
    const params = new URL(route.request().url()).searchParams

    if (params.get('template_id') !== 'eq.ink') return route.fallback()

    return route.fulfill({ json: [{ name: '水墨双栏' }] })
  })

  await page.route(rest + '/resume_config?*', (route) => {
    const params = new URL(route.request().url()).searchParams

    if (params.has('resume_id')) return route.fallback()

    const offset = Number(params.get('offset'))

    return route.fulfill({
      json: [
        {
          ...cloud.summary,
          template_binding: cloud.config.template_binding,
        },
        {
          ...cloud.summary,
          resume_id: '00000000-0000-4000-8000-000000000003',
          display_name: '第二份',
          template_binding: {
            ...cloud.config.template_binding,
            templateId: 'ink',
          },
        },
      ].slice(offset, offset + Number(params.get('limit'))),
    })
  })

  await page.route(rest + '/rpc/list_history_version_page', (r) => {
    const { p_keyword, p_milestone_only } = r.request().postDataJSON()

    const list = items.filter(
      (item) =>
        item.version_name.includes(p_keyword) &&
        (!p_milestone_only || item.milestone_name),
    )

    return r.fulfill({
      json: { items: list, total: list.length, latest: items[0] },
    })
  })

  await page.route(rest + '/rpc/pending_resume_restores', (route) =>
    route.fulfill({ json: [] }),
  )

  await page.route(rest + '/rpc/edit_resume_version_metadata?*', (route) => {
    const input = route.request().postDataJSON()

    expect(input).toEqual({
      p_resume_id: resumeId,
      p_version_id: 4,
      p_original: { version_name: '设计岗投递版' },
      p_changes: { version_name: '设计岗二面' },
    })

    const row = items.find((item) => item.id === input.p_version_id)!

    Object.assign(row, input.p_changes)
    updates.push(row.id)

    return route.fulfill({ json: row })
  })

  await page.route(rest + '/resume_config_versions?*', async (route) => {
    const id = Number(
      new URL(route.request().url()).searchParams.get('id')?.slice(3),
    )

    expect(route.request().method()).toBe('GET')
    reads.push(id)

    if (id === 3) await slow
    if (id === 2 && fail) {
      fail = false

      return route.fulfill({ status: 500, json: { message: '读取失败' } })
    }

    return route.fulfill({
      json: {
        snapshot: {
          ...snapshot,
          basics: {
            ...snapshot.basics,
            name: '林一帆',
            email: 'yifan@example.com',
          },
          job_intent: { ...snapshot.job_intent, jobIntent: '产品设计师' },
          edu_background: {
            items: [
              {
                entryId: 'edu',
                hidden: false,
                schoolName: '南城大学',
                professional: '工业设计',
                degree: '本科',
                duration: ['2019-09', '2023-06'],
                eduInfo: '主修人机交互、设计心理学与用户研究。',
              },
            ],
          },
          work_experience: {
            items: [
              {
                entryId: 'work',
                hidden: false,
                companyName: '川行科技',
                position: '产品设计师',
                workDuration: ['2023-07', '2026-06'],
                workInfo:
                  '负责在线文档和团队空间的体验设计，与前端工程师合作完善表单、导航和文档组件。',
              },
            ],
          },
          project_experience: {
            items: [
              {
                entryId: 'project',
                hidden: false,
                projectName: '多人协作编辑器',
                participantRole: '交互设计',
                projectDuration: ['2025-03', '2025-11'],
                projectInfo:
                  '负责文档评论、多人协作和版本回溯体验。通过用户访谈定位协作中的信息缺口，围绕编辑与反馈流程完成多轮原型验证。',
              },
            ],
          },
          self_evaluation: {
            content:
              id === 5
                ? '<p>历史正文5</p>' +
                  '<p>对照桌面和手机体验，记录可用性测试的发现。</p>'.repeat(
                    62,
                  ) +
                  '<p>末页记录</p>'
                : '历史正文' + id,
          },
        },
      },
    })
  })

  // 只替换系统打印窗口，保留分页、字体和打印副本的校验。
  await page.addInitScript(() => {
    if (window === parent) return

    window.print = () => {
      const pages = document.querySelectorAll('[data-resume-page]')

      parent.document.body.dataset.printedHistory = Array.from(
        pages,
        (node) => node.textContent,
      ).join('')
    }
  })

  await page.goto('/history')
  await page.getByRole('button', { name: '选择简历' }).click()

  await expect(
    page.getByRole('menuitemradio', { name: /测试简历/ }),
  ).toContainText('验收模板')

  await expect(
    page.getByRole('menuitemradio', { name: /第二份/ }),
  ).toContainText('水墨双栏')

  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 320, height: 720 })
  await page.getByRole('button', { name: '选择简历' }).click()

  await expect(
    page.getByRole('menuitemradio', { name: /第二份/ }),
  ).toContainText('水墨双栏')

  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('button', { name: '选择简历' }).click()
  await page.getByRole('menuitemradio', { name: /测试简历/ }).click()

  const timeline = page.getByRole('region', { name: '版本记录' })
  const preview = page.getByRole('region', { name: '简历预览' })

  const stop = (n: number) =>
    timeline.locator('[data-history-entry="' + n + '"]')

  await expect(page.locator('.history-stamp').first()).toContainText('验收模板')
  await expect(preview).toContainText('原文')
  await expect(stop(4)).toBeVisible()
  expect(reads).toEqual([])
  await stop(3).click()
  await expect.poll(() => reads).toContain(3)
  await stop(4).click()
  await expect(preview).toContainText('历史正文4')
  releaseSlow()
  await expect(page.getByRole('button', { name: '放大预览' })).toBeVisible()
  await expect(preview).not.toContainText('历史正文3')
  await stop(2).click()
  await preview.getByRole('button', { name: '重试' }).click()
  await expect(preview).toContainText('历史正文2')

  for (const width of [320, 390, 767, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width === 320 ? 640 : 844 })
    await stop(6).click()
    await expect(preview).toContainText('历史正文6')

    await expect(
      page.getByRole('button', { name: '恢复此版本', exact: true }),
    ).toBeInViewport()

    await expect(page.getByRole('button', { name: '放大预览' })).toBeVisible()

    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width)

    await stop(4).click()
    await expect(preview).toContainText('历史正文4')
  }

  expect(reads.filter((id) => id === 4)).toHaveLength(1)
  await expect(page.locator('.history-departing')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '放大预览' })).toBeVisible()
  await expectHistoryMotion(preview, stop)

  const compareTrigger = page.getByRole('button', { name: '与当前版本对比' })

  await compareTrigger.click()

  const compare = page.getByRole('dialog', { name: '版本对比' })

  await expect(
    compare.getByRole('button', { name: '对比目标版本' }),
  ).toContainText('当前内容')

  await expect(
    compare.getByRole('button', { name: '对比基准版本' }),
  ).toContainText('第 4 版')

  await page.keyboard.press('Escape')
  await expect(compareTrigger).toBeFocused()

  const restore = page.getByRole('button', { name: '恢复此版本', exact: true })

  await restore.click()

  await expect(
    page.getByRole('alertdialog', { name: /设计岗投递版/ }),
  ).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(restore).toBeFocused()
  await page.getByRole('button', { name: '编辑信息' }).click()
  await expect(page.getByLabel('版本名称')).toBeVisible()
  await page.getByLabel('版本名称').fill('未保存的版本名')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '继续编辑' }).click()
  await expect(page.getByLabel('版本名称')).toHaveValue('未保存的版本名')
  await page.getByRole('button', { name: '取消', exact: true }).click()
  await page.getByRole('button', { name: '放弃修改' }).click()
  await expect(page.getByRole('button', { name: '编辑信息' })).toBeFocused()
  expect(updates).toEqual([])
  await page.getByRole('button', { name: '编辑信息' }).click()
  await expect(page.getByLabel('版本名称')).toHaveValue('设计岗投递版')
  await page.getByLabel('版本名称').fill('设计岗二面')
  await page.getByRole('button', { name: '保存修改' }).click()
  await expect(page.getByRole('heading', { name: '设计岗二面' })).toBeVisible()
  await expect(stop(4)).toContainText('设计岗二面')
  expect(updates).toEqual([4])
  await page.getByRole('button', { name: '搜索版本', exact: true }).click()
  await page.getByLabel('搜索版本名、说明或标签').fill('不匹配')
  await page.keyboard.press('Escape')
  await expect(page.getByText('没有符合条件的版本')).toBeVisible()
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(restore).toBeInViewport({ ratio: 0.95 })

  await expect(page.getByRole('button', { name: '清除筛选' })).toBeInViewport({
    ratio: 0.95,
  })

  await page.getByRole('button', { name: '清除筛选' }).click()
  await expect(stop(4)).toBeVisible()

  await stop(1).click()
  await expect(preview).toContainText('历史正文1')

  const other = page.getByRole('button', { name: '更多版本操作' })

  await other.click()
  await page.getByRole('menuitem', { name: '与其他版本对比' }).click()

  await expect(
    compare.getByRole('button', { name: '对比基准版本' }),
  ).toContainText('第 1 版')

  await expect(
    compare.getByRole('button', { name: '对比目标版本' }),
  ).toContainText('第 2 版')

  await compare.getByRole('button', { name: '关闭版本对比' }).click()
  await expect(other).toBeFocused()

  await stop(5).click()

  const zoom = page.getByRole('button', { name: '放大预览' })

  await zoom.click()

  const enlarged = page.getByRole('dialog', { name: /简历预览/ })
  const last = enlarged.locator('[data-resume-page]').last()

  await expect(enlarged.locator('[data-resume-page]').nth(1)).toBeVisible()
  await expect(last).toContainText('末页记录')
  await last.scrollIntoViewIfNeeded()
  await expect(last).toBeInViewport()
  await page.keyboard.press('Escape')
  await expect(zoom).toBeFocused()
  await expect(stop(5)).toHaveAttribute('aria-pressed', 'true')
  await preview.getByRole('button', { name: '导出 PDF' }).click()

  await expect(page.locator('body')).toHaveAttribute(
    'data-printed-history',
    /历史正文5[\s\S]*末页记录/,
    { timeout: 15000 },
  )
})
