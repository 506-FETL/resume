import { expect, test } from '../../support/playwright/test'
import { openAssistant } from '../fixtures/assistant/actions'
import { ownerId, signIn } from '../../support/playwright/auth'
import { randomUUID } from 'node:crypto'

test('手机跨页勾选同名简历，取消保留选择，删除后回退末页并一次撤销', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 760 })
  await openAssistant(page, baseURL)

  const ids = await page.evaluate(async () => {
    const result = []

    for (let i = 0; i < 12; i++)
      result.push(await window.assistant.createLocal('内容' + i))

    return result
  })

  await page.goto('/resume')

  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })

  const cards = page.locator('[data-resume-row]')

  await expect(cards).toHaveCount(10)
  await button('多选').click()
  await expect(button('删除')).toBeDisabled()

  const first = await cards.first().getAttribute('data-resume-row')

  await cards.first().click()

  const all = page.getByRole('checkbox', { name: '全选本页' })

  await expect(all).toHaveAttribute('aria-checked', 'mixed')
  await expect(button('删除')).toBeInViewport({ ratio: 1 })
  await button('下一页简历').click()
  await expect(cards).toHaveCount(2)

  const last = await cards.evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-resume-row')),
  )

  await all.click()
  await expect(page.getByText('已选 3 份')).toBeVisible()

  const dlg = page.getByRole('dialog')

  for (let i = 0; i < 2; i++) {
    await button('删除').click()
    await expect(dlg.getByRole('listitem')).toHaveCount(3)

    if (i === 0) await page.keyboard.press('Escape')
    else await dlg.getByRole('button', { name: '取消' }).click()

    await expect(button('删除')).toBeFocused()
  }

  await button('删除').click()
  await button('确认删除').click()
  await expect(dlg).toBeHidden()
  await expect(cards).toHaveCount(9)

  expect(
    (
      await cards.evaluateAll((els) =>
        els.map((el) => el.getAttribute('data-resume-row')),
      )
    ).sort(),
  ).toEqual(ids.filter((id) => id !== first && !last.includes(id)).sort())

  await button('撤销删除').click()
  await expect(cards).toHaveCount(10)
  await button('下一页简历').click()
  await expect(cards).toHaveCount(2)
  await button('多选').click()
  await all.click()
  await button('取消').click()
  await expect(all).toHaveCount(0)
  await expect(button('多选')).toBeVisible()
})

test('云端按当前账户和选中 ID 删除，只重读一轮，已变化项须重新选择再确认', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1480, height: 920 })
  await signIn(page)
  await openAssistant(page, baseURL)

  const { templateBinding, ...fields } = await page.evaluate(() =>
    window.assistant.snapshot('测试'),
  )

  const rest = 'https://p0.invalid/rest/v1'

  let rows = ['前端开发', '示例简历', '示例简历', '交互设计师'].map(
    (display_name, i) => ({
      display_name,
      resume_id: randomUUID(),
      type: 'default',
      created_at: '2026-12-01T00:00:00Z',
      updated_at: `2026-12-0${5 - i}T08:00:00Z`,
      template_binding: templateBinding,
    }),
  )

  const original = rows.slice()
  let reads = 0
  const requests: string[][] = []

  await page.route(rest + '/rpc/get_resume_library_counts', (r) =>
    r.fulfill({
      json: {
        all: rows.length,
        roots: rows.length,
        variants: 0,
        readyVariants: 0,
        pending: 0,
      },
    }),
  )

  const impact = (id: string) => ({
    revision: original.find((row) => row.resume_id === id)!.updated_at,
    versions: 1,
    shares: 0,
    comments: 0,
    jobs: 0,
    dependent: false,
  })

  await page.route(rest + '/rpc/prepare_resume_deletion', (route) => {
    const { p_owner, p_resume_ids: ids } = route.request().postDataJSON()

    expect(p_owner).toBe(ownerId)

    return route.fulfill({
      json: Object.fromEntries(ids.map((id: string) => [id, impact(id)])),
    })
  })

  await page.route(rest + '/rpc/delete_confirmed_resumes', (route) => {
    const { p_owner, p_targets: targets } = route.request().postDataJSON()

    expect(p_owner).toBe(ownerId)

    const ids: string[] = targets.map((target: { id: string }) => target.id)

    expect(targets).toEqual(
      ids.map((id) => ({
        id,
        revision: impact(id).revision,
        impact: impact(id),
      })),
    )

    requests.push(ids)
    rows = rows.filter((row) => row.resume_id !== ids[0])

    return route.fulfill({
      json: ids.map((id, index) => ({
        id,
        status: index === 0 ? 'removed' : 'changed',
      })),
    })
  })

  await page.route(rest + '/resume_config?*', (route) => {
    const req = route.request()
    const query = new URL(req.url()).searchParams
    const id = query.get('resume_id')

    expect(req.method()).toBe('GET')

    if (id)
      return route.fulfill({
        json: rows
          .filter((r) => id.includes(r.resume_id))
          .map((row) => ({ ...fields, ...row })),
      })

    reads++

    return route.fulfill({ json: query.get('offset') === '0' ? rows : [] })
  })

  await page.goto('/resume')

  const cards = page.locator('[data-resume-row]')

  await expect(cards).toHaveCount(4)

  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })

  await button('多选').click()

  const selections = page.getByRole('checkbox', { name: /选择示例简历/ })

  await selections.first().press('Space')
  await selections.last().click()
  await expect(page.getByText('已选 2 份')).toBeVisible()

  const before = reads

  await button('删除').click()
  await expect(page.getByRole('dialog')).toContainText('永久删除')
  expect(requests).toHaveLength(0)
  await button('确认删除').click()
  await expect(cards).toHaveCount(3)
  await expect(button('多选')).toBeVisible()

  expect(requests).toEqual([[original[1].resume_id, original[2].resume_id]])

  expect(reads).toBe(before + 1)
  await button('多选').click()
  await expect(selections).toHaveCount(1)
  await expect(selections).not.toBeChecked()
  await selections.click()
  await expect(selections).toBeChecked()
  await button('删除').click()
  await button('确认删除').click()
  await expect(cards).toHaveCount(2)
  await expect(button('多选')).toBeVisible()
  expect(requests[1]).toEqual([original[2].resume_id])
  await page.reload()
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toContainText('前端开发')
  await expect(cards.last()).toContainText('交互设计师')
})
