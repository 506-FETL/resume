import { expect, test } from '../../support/playwright/test'
import { ownerId } from '../../support/playwright/auth'
import { prepareMobileAccount, rest } from '../fixtures/mobile-account'
import { waitForAssistant } from '../fixtures/assistant/actions'
import { resumeId, serveCloudResume } from '../fixtures/cloud'

test.beforeEach(prepareMobileAccount)

test('历史版本列表失败可重试，空账户不显示无效控件', async ({ page }) => {
  let failing = true

  await page.route(rest + '/resume_config?*', (route) =>
    failing
      ? route.fulfill({ status: 403, json: { message: '列表读取失败' } })
      : route.fulfill({ json: [] }),
  )

  await page.goto('/history')
  await expect(page.getByText('简历列表暂时不可用')).toBeVisible()
  failing = false
  await page.getByRole('button', { name: '重新加载' }).click()
  await expect(page.getByText('同步后即可保存版本')).toBeVisible()

  await expect(
    page.getByRole('link', { name: '前往我的简历' }),
  ).toHaveAttribute('href', '/resume')

  await expect(
    page.getByRole('button', { name: /选择简历|保存.*版本/ }),
  ).toHaveCount(0)
})

test('恢复回执暂不可读时仍展示正文，刷新后仅确认原操作，不重放恢复', async ({
  page,
}) => {
  await page.goto('/tests/browser/fixtures/assistant/assistant.html')
  await waitForAssistant(page)
  await serveCloudResume(page)

  await page.evaluate((id) => {
    localStorage.setItem(
      'current-resume-storage',
      JSON.stringify({
        version: 1,
        state: { resumeId: id, resumeType: 'default' },
      }),
    )
  }, resumeId)

  const operation = '12345678-1111-4444-9999-000000000001'
  const acknowledged: unknown[] = []
  let unavailable = true
  let restores = 0

  await page.route(rest + '/rpc/restore_resume_version', (route) => {
    restores++

    return route.abort()
  })

  await page.route(rest + '/rpc/list_history_version_page', (route) =>
    route.fulfill({ json: { items: [], total: 0, latest: null } }),
  )

  await page.route(rest + '/rpc/pending_resume_restores', (route) => {
    expect(route.request().postDataJSON()).toEqual({ p_resume_id: resumeId })

    if (unavailable)
      return route.fulfill({
        status: 404,
        json: { code: 'PGRST202', message: '未找到函数' },
      })

    return route.fulfill({
      json: [
        {
          operation_id: operation,
          target_no: 3,
          restored_id: 7,
          still_current: false,
          version_exists: false,
        },
      ],
    })
  })

  await page.route(rest + '/rpc/acknowledge_resume_restores', (route) => {
    acknowledged.push(route.request().postDataJSON())

    return route.fulfill({ status: 204 })
  })

  await page.goto('/history')

  await expect(
    page.getByText('暂时无法核对上次恢复结果，请刷新版本记录后再试'),
  ).toBeVisible()

  const preview = page.getByRole('region', { name: '简历预览' })

  await expect(preview).toContainText('原文')
  expect(acknowledged).toEqual([])

  unavailable = false
  await page.reload()

  await expect(
    page.getByText('此前已恢复到 V3。恢复记录后来已被删除。'),
  ).toBeVisible()

  await expect(preview).toContainText('原文')

  expect(acknowledged).toEqual([
    { p_resume_id: resumeId, p_operations: [operation] },
  ])

  expect(restores).toBe(0)
})

test('历史版本先选云端简历，保存首版后显示版本记录', async ({ page }) => {
  await page.goto('/tests/browser/fixtures/assistant/assistant.html')
  await waitForAssistant(page)

  const cloud = await serveCloudResume(page)
  const writes: unknown[] = []

  await page.route(rest + '/resume_config?*', (route) => {
    const params = new URL(route.request().url()).searchParams

    if (params.has('resume_id')) return route.fallback()

    return route.fulfill({
      json: params.get('offset') === '0' ? [cloud.summary] : [],
    })
  })

  await page.route(rest + '/rpc/list_history_version_page', (route) =>
    route.fulfill({
      json: { items: [], total: 0, latest: null },
    }),
  )

  await page.route(rest + '/rpc/pending_resume_restores', (route) =>
    route.fulfill({ json: [] }),
  )

  await page.route(rest + '/rpc/save_resume_version_once', (route) => {
    const body = route.request().postDataJSON()
    const { snapshot, ...metadata } = body.p_command
    const created = new Date().toISOString()

    writes.push(body)
    expect(snapshot).toHaveProperty('templateBinding')

    return route.fulfill({
      json: {
        operation_id: body.p_operation,
        resume_id: body.p_resume_id,
        kind: body.p_kind,
        replayed: false,
        active_id: null,
        version: {
          ...metadata,
          id: 1,
          user_id: ownerId,
          resume_id: resumeId,
          version_no: 1,
          created_at: created,
          updated_at: created,
          source_type: 'manual',
          status: 'frozen',
          document_revision: 1,
        },
      },
    })
  })

  await page.goto('/history')
  await page.getByRole('button', { name: '选择简历', exact: true }).click()
  await page.getByRole('menuitemradio', { name: /测试简历/ }).click()

  const preview = page.getByRole('region', { name: '简历预览' })
  const timeline = page.getByRole('region', { name: '版本记录' })

  await expect(preview).toContainText('原文')
  await expect(timeline).toHaveCount(0)

  const zoom = page.getByRole('button', { name: '放大预览' })

  await expect(zoom).toBeEnabled()

  for (let round = 0; round < 2; round++) {
    await zoom.click()

    const enlarged = page.getByRole('dialog', { name: /简历预览/ })

    await expect(enlarged).toContainText('原文')

    const sheet = enlarged.locator('[data-resume-page]').first()

    const pageWidth = () =>
      sheet.evaluate((el) => el.getBoundingClientRect().width)

    await expect.poll(pageWidth).toBeLessThan(390)
    await enlarged.getByRole('button', { name: '原尺寸' }).click()
    await expect.poll(pageWidth).toBeGreaterThan(700)
    await enlarged.getByRole('button', { name: '适应宽度' }).click()
    await expect.poll(pageWidth).toBeLessThan(390)
    await page.keyboard.press('Escape')
    await expect(zoom).toBeFocused()
  }

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('button', { name: '保存首个版本' }).click()
  await page.getByLabel('版本名称').fill('首份投递稿')
  await page.getByRole('button', { name: '保存为新版本' }).click()

  await expect(
    page.getByText('首份投递稿', { exact: true }).first(),
  ).toBeVisible()

  await expect(page.getByText('已保存至 V1')).toBeVisible()

  await expect(page.getByRole('button', { name: '保存当前版本' })).toHaveCount(
    0,
  )

  await expect(timeline).toBeVisible()

  const first = timeline.locator('[data-history-entry="1"]')

  await first.click()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await expect(preview).toContainText('原文')
  await expect(zoom).toBeEnabled()

  const edit = page.getByRole('button', { name: '编辑信息' })

  await edit.click()

  const editing = page.getByRole('dialog', { name: /编辑版本信息/ })

  await expect(editing.getByLabel('版本名称')).toHaveValue('首份投递稿')
  await expect(editing.getByRole('button', { name: '保存修改' })).toBeDisabled()
  await editing.getByRole('button', { name: '取消', exact: true }).click()
  await expect(edit).toBeFocused()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(preview).toBeVisible()
  await first.focus()
  await first.press('ArrowLeft')

  await expect(
    timeline.locator('[data-history-entry="current"]'),
  ).toHaveAttribute('aria-pressed', 'true')

  expect(writes).toEqual([
    expect.objectContaining({
      p_owner: ownerId,
      p_resume_id: resumeId,
      p_kind: 'manual',
      p_operation: expect.any(String),
      p_command: expect.objectContaining({
        base_updated_at: cloud.summary.updated_at,
        version_name: '首份投递稿',
        content_hash: expect.any(String),
      }),
    }),
  ])
})
