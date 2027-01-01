import { expect, test, type Page } from '@playwright/test'
import { createExample } from '../../support/playwright/editor-example'
import { signIn, ownerId } from '../../support/playwright/auth'

test.use({ hasTouch: true })

async function setupTransfer(
  page: Page,
  baseURL: string | undefined,
  width: number,
  { chunk, receipt }: { chunk?: string; receipt?: Promise<void> },
) {
  await createExample(page, baseURL)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width, height: 900 })
  await signIn(page)
  await page.routeWebSocket('**/*', () => {})

  const attempts: URL[] = []

  if (chunk)
    await page.route(`**/assets/${chunk}-*.js*`, (route) => {
      attempts.push(new URL(route.request().url()))

      return attempts.length === 1 ? route.abort() : route.continue()
    })

  const uploads: {
    resume_id: string
    user_id: string
    basics: { name: string }
  }[] = []

  await page.route('**/rest/v1/rpc/get_resume_library_counts', (r) =>
    r.fulfill({
      json: {
        all: uploads.length,
        roots: uploads.length,
        variants: 0,
        readyVariants: 0,
        pending: 0,
      },
    }),
  )

  await page.route('**/rest/v1/resume_config?*', async (r) => {
    if (r.request().method() === 'POST') {
      const row = r.request().postDataJSON()

      uploads.push(row)
      await receipt

      return r.fulfill({ json: { resume_id: row.resume_id }, status: 201 })
    }

    return r.fulfill({
      json: uploads.map((row) => ({
        ...row,
        created_at: '2026-11-01T00:00:00Z',
        updated_at: '2026-12-15T00:00:00Z',
      })),
    })
  })

  await page.goto('/resume')

  const trigger = page.getByRole('button', { name: /同步本地简历/ })
  const dialog = page.getByRole('dialog', { name: '同步本地简历到云端' })
  const submit = dialog.getByRole('button', { name: '同步 1 个简历' })
  const rows = page.locator('[data-resume-row]')

  await expect(rows).toHaveCount(1)

  return { trigger, dialog, submit, rows, uploads, attempts }
}

for (const [index, chunk] of ['migration', 'transfer'].entries()) {
  test(`同步时 ${chunk} 加载失败，刷新后只提交一次`, async ({
    page,
    baseURL,
  }) => {
    const { trigger, dialog, submit, rows, uploads, attempts } =
      await setupTransfer(page, baseURL, index ? 768 : 390, { chunk })

    const original = await rows.getAttribute('data-resume-row')

    for (let i = 0; i < 2; i++) {
      await trigger.tap()
      await expect(submit).toBeEnabled()
      await page.keyboard.press('Escape')
      await expect(trigger).toBeFocused()
    }

    await trigger.tap()
    await expect(submit).toBeEnabled()
    expect(attempts).toHaveLength(0)
    await submit.tap()
    await expect(page.getByText('同步失败，请刷新页面后重试')).toBeVisible()
    expect(uploads).toHaveLength(0)
    await expect(rows).toHaveAttribute('data-resume-row', original!)
    await page.reload()
    await trigger.tap()
    await expect(submit).toBeEnabled()
    await submit.tap()
    await expect(dialog).toHaveCount(0)
    await expect(trigger).toHaveCount(0)
    expect(attempts).toHaveLength(2)
    expect(attempts[1].origin).toBe(baseURL)
    expect(attempts[1].pathname).toBe(attempts[0].pathname)
    expect(attempts[1].search).toBe(attempts[0].search)
    expect(uploads).toHaveLength(1)
    expect(uploads[0].user_id).toBe(ownerId)
    expect(uploads[0].basics.name).toBe('示例用户')
    await expect(rows).toHaveAttribute('data-resume-row', uploads[0].resume_id)
    await expect(page.getByRole('tabpanel')).toBeFocused()
    await page.reload()
    await expect(rows).toHaveAttribute('data-resume-row', uploads[0].resume_id)
    expect(uploads).toHaveLength(1)
  })
}

for (const moved of [false, true]) {
  test(`同步最后一份时先关窗，回执到达后${moved ? '保留用户新焦点' : '焦点从消失的按钮移到列表'}`, async ({
    page,
    baseURL,
  }) => {
    let release!: () => void

    const receipt = new Promise<void>((resolve) => {
      release = resolve
    })

    const { trigger, dialog, submit, rows, uploads } = await setupTransfer(
      page,
      baseURL,
      1440,
      { receipt },
    )

    const create = page.getByRole('button', { name: '创建简历', exact: true })

    try {
      await trigger.press('Enter')
      await submit.click()
      await expect.poll(() => uploads.length).toBe(1)
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await expect(trigger).toBeFocused()

      if (moved) await create.focus()
    } finally {
      release()
    }

    await expect(trigger).toHaveCount(0)
    await expect(rows).toHaveAttribute('data-resume-row', uploads[0].resume_id)
    await expect(moved ? create : page.getByRole('tabpanel')).toBeFocused()
    expect(uploads).toHaveLength(1)
  })
}
