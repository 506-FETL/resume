import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '../../support/playwright/test'
import { ownerId, signIn } from '../../support/playwright/auth'
import { openAssistant } from '../fixtures/assistant/actions'

const rest = 'https://p0.invalid/rest/v1'
const counts = { variants: 0, readyVariants: 0, pending: 0 }

test.beforeEach(async ({ page, baseURL }) => {
  await signIn(page)
  await page.routeWebSocket('**/*', () => {})
  await openAssistant(page, baseURL)
})

for (const entry of ['封面', '菜单'])
  test(`上一笔绑定已发出时经${entry}编辑另一份稿件，沿用真实绑定且只进入最后选择的编辑器`, async ({
    page,
  }) => {
    const { templateBinding, ...data } = await page.evaluate(() =>
      window.assistant.snapshot('岗位选稿'),
    )

    const jobId = randomUUID()

    const rows = ['第一份', '第二份'].map((display_name, index) => ({
      ...data,
      basics: { ...data.basics, name: display_name },
      resume_id: randomUUID(),
      display_name,
      user_id: ownerId,
      type: 'default',
      template_binding: templateBinding,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: `2026-12-0${5 - index}T00:00:00Z`,
    }))

    const [first, second] = rows
    const writes: string[] = []
    let selected: typeof first | undefined

    const job = () => ({
      id: jobId,
      user_id: ownerId,
      company: '测试公司',
      position: '开发',
      resume_id: selected?.resume_id ?? null,
      resume: selected ?? null,
      jd_text: '开发岗位',
    })

    await page.route(rest + '/company?*', (r) => r.fulfill({ json: job() }))

    await page.route(rest + '/rpc/get_automerge_snapshot?*', (r) =>
      r.fulfill({ json: [] }),
    )

    await page.route(rest + '/rpc/save_resume_document', (r) =>
      r.fulfill({ json: { ...selected, description: null } }),
    )

    await page.route('**/functions/v1/resume-comments*', (r) =>
      r.fulfill({ json: { threads: [] } }),
    )

    await page.route(rest + '/rpc/get_resume_library_counts', (r) =>
      r.fulfill({ json: { ...counts, all: 2, roots: 2 } }),
    )

    await page.route(rest + '/resume_config?*', (r) => {
      const query = new URL(r.request().url()).searchParams
      const id = query.get('resume_id')
      const matched = rows.filter((row) => !id || id.includes(row.resume_id))

      if (query.get('select') === 'resume_id') {
        expect(query.get('user_id')).toBe('eq.' + ownerId)

        return r.fulfill({ json: { resume_id: matched[0].resume_id } })
      }

      return r.fulfill({
        json: r.request().headers().accept?.includes('object')
          ? matched[0]
          : matched,
      })
    })

    let release!: () => void

    const wait = new Promise<void>((resolve) => {
      release = resolve
    })

    await page.route(rest + '/rpc/write_tracker_fields*', async (r) => {
      const { p_expected, p_patch, p_job_id } = r.request().postDataJSON()

      expect(p_job_id).toBe(jobId)
      expect(p_expected).toEqual({ resume_id: selected?.resume_id ?? null })
      writes.push(p_patch.resume_id)

      if (writes.length === 1) await wait

      selected = rows.find((row) => row.resume_id === p_patch.resume_id)
      await r.fulfill({ json: job() })
    })

    await page.goto('/resume?jobId=' + jobId)

    try {
      if (entry === '封面')
        await page
          .locator(`[data-resume-row="${first.resume_id}"]`)
          .getByRole('button', { name: '设为准备简历' })
          .click()
      else await page.getByRole('button', { name: '编辑第一份' }).click()

      await expect.poll(() => writes.length).toBe(1)

      if (entry === '封面')
        await page.getByRole('button', { name: '编辑第二份' }).click()
      else {
        await page.addStyleTag({
          content:
            '[role=menu][data-state=closed]{animation-duration: 2s !important}',
        })

        await page
          .locator(`[data-resume-row="${second.resume_id}"]`)
          .getByRole('button', { name: '简历更多操作' })
          .click()

        await page.getByRole('menuitem', { name: '继续编辑' }).click()
      }

      expect(writes).toEqual([first.resume_id])
      expect(page.url()).not.toContain('/editor')
    } finally {
      release()
    }

    await expect(page).toHaveURL(
      new RegExp('/resume/editor\\?jobId=' + jobId + '$'),
    )

    expect(writes).toEqual([first.resume_id, second.resume_id])
    expect(selected?.resume_id).toBe(second.resume_id)

    const name = page.getByRole('textbox', { name: /姓名/ }).first()
    const edit = page.getByRole('button', { name: '编辑简历', exact: true })

    await expect(name.or(edit).first()).toBeVisible({ timeout: 15000 })

    if (!(await name.isVisible())) await edit.click()

    await expect(name).toHaveValue('第二份')
    await expect(page.locator('[data-route-viewport]')).toHaveCount(1)

    await expect(
      page.getByText('测试公司 · 开发', { exact: true }),
    ).toBeVisible()

    await expect(name).toHaveValue('第二份')
  })

async function localDrafts(page: Page, acknowledged?: Promise<void>) {
  const ids = await page.evaluate(async () => [
    await window.assistant.createLocal('内容甲'),
    await window.assistant.createLocal('内容乙'),
  ])

  const uploads: {
    resume_id: string
    user_id: string
    self_evaluation: { content: string }
  }[] = []

  await page.route(rest + '/rpc/get_resume_library_counts', (r) =>
    r.fulfill({
      json: { ...counts, all: uploads.length, roots: uploads.length },
    }),
  )

  await page.route(rest + '/resume_config?*', async (r) => {
    if (r.request().method() === 'POST') {
      const row = r.request().postDataJSON()

      uploads.push(row)
      await acknowledged

      return r.fulfill({ json: { resume_id: row.resume_id }, status: 201 })
    }

    const query = new URL(r.request().url()).searchParams
    const id = query.get('resume_id')

    const rows = uploads
      .filter((row) => !id || id.includes(row.resume_id))
      .map((row) => ({
        ...row,
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
      }))

    return r.fulfill({ json: rows })
  })

  await page.goto('/resume')

  const trigger = page.getByRole('button', { name: /同步本地简历/ })
  const dialog = page.getByRole('dialog', { name: '同步本地简历到云端' })
  const cards = page.locator('[data-resume-row]')

  await expect(cards).toHaveCount(2)

  return { ids, cards, trigger, dialog, uploads }
}

test('只上传勾选的同名本地稿，核对云端内容与剩余本地稿，重新开窗不重复上传', async ({
  page,
}) => {
  await page.setViewportSize({ width: 767, height: 860 })

  const { ids, cards, trigger, dialog, uploads } = await localDrafts(page)

  const retained = await cards.first().getAttribute('data-resume-row')

  expect(ids).toContain(retained)

  await trigger.click()

  const choices = dialog.getByRole('checkbox', { name: '选择本地测试' })

  await expect(choices).toHaveCount(2)
  expect(uploads).toHaveLength(0)
  await choices.first().click()
  await dialog.getByRole('button', { name: '同步 1 个简历' }).click()
  await expect(choices).toHaveCount(1)
  await expect(dialog.getByRole('button', { name: '稍后同步' })).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await trigger.click()
  await expect(choices).toHaveCount(1)
  await expect(choices).toBeChecked()
  await page.keyboard.press('Escape')
  expect(uploads).toHaveLength(1)
  expect(uploads[0].user_id).toBe(ownerId)

  expect(uploads[0].self_evaluation.content).toBe(
    retained === ids[0] ? '内容乙' : '内容甲',
  )

  await expect(page.locator(`[data-resume-row="${retained}"]`)).toBeVisible()

  await expect(
    page.locator(`[data-resume-row="${uploads[0].resume_id}"]`),
  ).toBeVisible()

  await page.reload()
  await expect(page.locator('[data-resume-row]')).toHaveCount(2)
  await expect(page.locator(`[data-resume-row="${retained}"]`)).toBeVisible()
  expect(uploads).toHaveLength(1)
})

test('上传回执未到时可以关窗，单删和批删都跳过同步中的稿件，另一份仍可撤销', async ({
  page,
}) => {
  let finish!: () => void

  const pending = new Promise<void>((resolve) => {
    finish = resolve
  })

  const { cards, trigger, dialog, uploads } = await localDrafts(page, pending)

  const [target, other] = await cards.evaluateAll((rows) =>
    rows.map((row) => row.getAttribute('data-resume-row')),
  )

  const row = (id: string | null) => page.locator(`[data-resume-row="${id}"]`)

  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })

  await button('多选').click()
  await page.getByRole('checkbox', { name: '全选本页' }).click()
  await expect(page.getByText('已选 2 份')).toBeVisible()

  try {
    await trigger.press('Enter')
    await dialog.getByRole('checkbox', { name: '选择本地测试' }).last().click()
    await button('同步 1 个简历').click()
    await expect.poll(() => uploads.length).toBe(1)
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
    await trigger.press('Enter')
    await expect(dialog.getByRole('button', { name: /同步中/ })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(row(target).getByRole('checkbox')).toBeDisabled()
    await button('删除').click()
    await button('确认删除').click()
    await expect(row(other)).toHaveCount(0)
    await expect(row(target)).toBeVisible()
    await button('撤销删除').click()
    await expect(row(other)).toBeVisible()
    await expect(button('多选')).toBeVisible()
    await row(target).getByRole('button', { name: '简历更多操作' }).click()
    await page.getByRole('menuitem', { name: '删除简历' }).click()

    await page
      .getByRole('dialog')
      .getByRole('button', { name: '删除', exact: true })
      .click()

    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(row(target)).toBeVisible()
    expect(uploads).toHaveLength(1)
  } finally {
    finish()
  }

  await expect(row(uploads[0].resume_id)).toBeVisible()
  await expect(row(target)).toHaveCount(0)
  await expect(row(other)).toBeVisible()
  expect(uploads).toHaveLength(1)
})
