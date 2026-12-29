import { expect, test } from '../../support/playwright/test'
import { waitForAssistant } from '../fixtures/assistant/actions'
import { makeLink, serveLinks } from './share-center-data'
import { serveTemplate } from '../../support/playwright/template'

const rest = 'https://p0.invalid/rest/v1'

const history = {
  id: 128,
  version_no: 3,
  version_name: '研发版',
  created_at: '2026-12-14T00:00:00Z',
}

test('新建审阅分享只在提交时读取所选历史版本，重试保留草稿', async ({
  page,
  baseURL,
}) => {
  const link = { ...makeLink(1, '审阅'), purpose: 'review' }
  const record = makeLink(2, '研发复核')

  const created = {
    ...record,
    purpose: 'review',
    version_id: history.id,
    version: { id: history.id, document_revision: 1 },
    current_release: {
      ...record.current_release,
      source_version_id: history.id,
      source_version_label: history.version_name,
    },
    show_email: false,
    allow_comments: true,
  }

  const links = [link]

  await serveLinks(page, baseURL, links)
  await serveTemplate(page)
  await page.goto('/tests/browser/fixtures/assistant/assistant.html')
  await waitForAssistant(page)

  const snapshot = await page.evaluate(() =>
    window.assistant.snapshot('历史版本的内容'),
  )

  const reads: string[] = []
  const writes: unknown[] = []

  await page.route(rest + '/rpc/get_share_version_options', (route) =>
    route.fulfill({ json: [history] }),
  )

  await page.route(rest + '/resume_config_versions?*', (route) => {
    const params = new URL(route.request().url()).searchParams

    reads.push(params.get('resume_id') + '/' + params.get('id'))

    return route.fulfill({
      json: {
        ...history,
        snapshot,
        document_revision: 1,
        projection_reference_date: '2026-12-14',
      },
    })
  })

  await page.route('https://p0.invalid/functions/v1/resume-share*', (route) => {
    const { op, ownerId, command } = route.request().postDataJSON()

    if (op !== 'create_release') return route.fallback()

    expect(ownerId).toBe(link.user_id)
    writes.push(command)

    if (writes.length === 1)
      return route.fulfill({
        status: 400,
        json: { message: '创建失败，请重试' },
      })

    created.token = command.p_token
    links.unshift(created)

    return route.fulfill({ json: { record: created } })
  })

  await page.route(rest + '/resume_shares?*', (route) =>
    route.fulfill({ json: created }),
  )

  await page.goto('/share')
  await page.getByRole('button', { name: '新建分享' }).click()

  const drawer = page.getByRole('dialog')

  await drawer.getByRole('combobox', { name: '选择简历', exact: true }).click()
  await page.getByRole('option', { name: '全栈开发' }).click()

  const version = drawer.getByRole('combobox', { name: /分享版本/ })

  await version.click()
  await page.getByRole('option', { name: /研发版/ }).click()
  await drawer.getByLabel('链接名称').fill('研发复核')
  await drawer.getByRole('switch', { name: /显示邮箱/ }).click()
  expect(reads).toEqual([])

  const submit = drawer.getByRole('button', { name: '创建分享' })

  await submit.click()
  await expect.poll(() => writes.length).toBe(1)
  expect(reads).toEqual(['eq.' + link.resume_id + '/eq.' + history.id])

  expect(writes[0]).toMatchObject({
    p_resume_id: link.resume_id,
    p_operation_id: expect.any(String),
    p_from_freeze: false,
    p_source_kind: 'history',
    p_source_version_id: history.id,
    p_version_id: history.id,
    p_source_version_no: 3,
    p_source_version_label: '研发版',
    p_purpose: 'review',
    p_label: '研发复核',
    p_show_phone: true,
    p_show_email: false,
    p_allow_comments: true,
  })

  await expect(drawer.getByLabel('链接名称')).toHaveValue('研发复核')
  await expect(version).toHaveText('固定版本 · V3 · 研发版')
  await submit.click()
  await expect(drawer).toHaveCount(0)
  await expect(page.getByText('研发复核', { exact: true })).toBeVisible()
  expect(writes).toHaveLength(2)
})

test('编辑分享在小屏保留用途、版本、原密码和精确到期时间，可单独移除密码', async ({
  page,
  baseURL,
}) => {
  const link = {
    ...makeLink(2, '内推'),
    purpose: 'review',
    has_password: true,
    expires_at: '2036-01-01T10:01:23.000Z',
  }

  await page.setViewportSize({ width: 320, height: 620 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await serveLinks(page, baseURL, [link])

  const updates: unknown[] = []

  await page.route('https://p0.invalid/functions/v1/resume-share*', (route) => {
    const body = route.request().postDataJSON()

    if (body.op !== 'update_settings') return route.fallback()

    expect(body.expectedRevision).toBe(link.settings_revision)
    updates.push(body)
    link.settings_revision++

    if ('showPhone' in body) link.show_phone = body.showPhone
    if ('showEmail' in body) link.show_email = body.showEmail
    if ('allowComments' in body) link.allow_comments = body.allowComments
    if ('password' in body) link.has_password = body.password !== null

    return route.fulfill({
      json: {
        ok: true,
        settingsRevision: link.settings_revision,
        settings: link,
      },
    })
  })

  await page.route(rest + '/resume_shares?*', (route) =>
    route.fulfill({ json: link }),
  )

  await page.goto('/share')

  const edit = page.getByRole('button', { name: '编辑设置' })
  const dialog = page.getByRole('dialog')
  const save = dialog.getByRole('button', { name: '保存设置' })
  const password = dialog.getByRole('switch', { name: /需要访问密码/ })

  await edit.press('Enter')
  await expect(dialog).toContainText('请人审阅')
  await expect(dialog).toContainText('固定版本 · V3 · 投递版')
  await expect(dialog.getByLabel('新密码')).toHaveValue('')
  await expect(save).toBeDisabled()
  await expect(password).toBeChecked()
  await dialog.getByRole('switch', { name: /显示手机号/ }).click()
  await dialog.getByRole('switch', { name: /显示邮箱/ }).click()

  const comments = dialog.getByRole('switch', { name: '允许评论' })

  await expect(comments).toBeEnabled()
  await expect(comments).toBeChecked()
  await save.click()
  await expect(edit).toBeFocused()

  expect(updates[0]).toEqual({
    op: 'update_settings',
    shareId: link.id,
    expectedRevision: 1,
    showPhone: false,
    showEmail: false,
  })

  expect(updates[0]).not.toHaveProperty('password')
  await edit.press('Enter')
  await expect(comments).toBeChecked()
  await comments.click()

  await expect(
    dialog.getByRole('switch', { name: /显示手机号/ }),
  ).not.toBeChecked()

  await expect(
    dialog.getByRole('switch', { name: /显示邮箱/ }),
  ).not.toBeChecked()

  await password.click()
  await expect(dialog.getByLabel('新密码')).toBeHidden()
  await save.click()
  await expect(edit).toBeFocused()

  expect(updates[1]).toEqual({
    op: 'update_settings',
    shareId: link.id,
    expectedRevision: 2,
    password: null,
    allowComments: false,
  })
})

test('展示链接能更换历史版本，编辑时可设置密码并单独开启评论', async ({
  page,
  baseURL,
}) => {
  const link = {
    ...makeLink(1, '展示'),
    purpose: 'showcase',
    show_phone: false,
    show_email: false,
    allow_comments: false,
  }

  await serveLinks(page, baseURL, [link])

  await page.route(rest + '/rpc/get_share_version_options', (route) =>
    route.fulfill({ json: [history] }),
  )

  await page.goto('/share')

  const trigger = page.getByRole('button', { name: '更换分享版本' })

  await trigger.press('Enter')

  const dialog = page.getByRole('dialog')
  const version = dialog.getByRole('combobox', { name: /分享版本/ })

  await version.press('Enter')
  await page.getByRole('option', { name: /研发版/ }).click()
  await expect(version).toHaveText('固定版本 · V3 · 研发版')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()

  const edit = page.getByRole('button', { name: '编辑设置' })

  await edit.press('Enter')

  const comments = dialog.getByRole('switch', { name: '允许评论' })

  await expect(comments).not.toBeChecked()
  await comments.press('Space')
  await expect(comments).toBeChecked()

  await expect(
    dialog.getByRole('switch', { name: /显示手机号/ }),
  ).not.toBeChecked()

  await expect(
    dialog.getByRole('switch', { name: /显示邮箱/ }),
  ).not.toBeChecked()

  await dialog.getByRole('switch', { name: /需要访问密码/ }).click()
  await dialog.getByRole('button', { name: '保存设置' }).click()
  await expect(dialog.getByRole('alert')).toBeVisible()

  const input = dialog.getByLabel('访问密码', { exact: true })

  await input.fill('example')
  await dialog.getByRole('button', { name: '显示访问密码' }).click()
  await expect(input).toHaveAttribute('type', 'text')
  await page.keyboard.press('Escape')
  await expect(edit).toBeFocused()
})
