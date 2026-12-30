import { expect, test } from '../../support/playwright/test'
import { ownerId } from '../../support/playwright/auth'
import { openBoard } from './tracker-board-data'
import { api } from './tracker-workspace-data'

test('旧联系人默认显示女头像，取消恢复原图，仅改头像保存后刷新仍生效', async ({
  page,
  baseURL,
}) => {
  const [job] = await openBoard(page, baseURL)

  const lin = {
    id: crypto.randomUUID(),
    name: '林老师',
    role: '面试官',
    channel: 'lin@example.com',
    note: '负责技术面试',
  }

  const other = {
    id: crypto.randomUUID(),
    name: '陈老师',
    role: '招聘专员',
    channel: 'chen@example.com',
    note: '安排面试时间',
  }

  const writes: unknown[] = []
  let contacts = [lin, other]

  await page.route('https://p0.invalid/rest/v1/job_submissions?*', (route) =>
    route.fulfill({ json: [] }),
  )

  await page.route(api + 'write_tracker_fields*', (route) => {
    const body = route.request().postDataJSON()

    writes.push(body)
    contacts = body.p_patch.contacts
    job.updated_at = new Date().toISOString()

    return route.fulfill({ json: { contacts, updated_at: job.updated_at } })
  })

  await page.route('https://p0.invalid/rest/v1/company?*', (route) => {
    const request = route.request()
    const query = new URL(request.url()).searchParams

    if (
      query.get('id') !== 'eq.' + job.id ||
      query.get('user_id') !== 'eq.' + ownerId
    )
      return route.abort()

    if (request.method() !== 'GET') return route.abort()

    if (query.get('select') === 'contacts')
      return route.fulfill({ json: { contacts } })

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

  const detail = page.getByRole('region', { name: '职位详情' })
  const edit = detail.getByRole('button', { name: '编辑联系人林老师' })
  const woman = detail.getByRole('radio', { name: '女头像' })
  const man = detail.getByRole('radio', { name: '男头像' })
  const save = detail.getByRole('button', { name: '保存', exact: true })

  const openContacts = async () => {
    await page.getByRole('button', { name: '查看 云杉 产品工程师' }).click()
    await detail.getByRole('tab', { name: '联系人与简历' }).click()
  }

  const expectAvatar = async (name: string, avatar: 'woman' | 'man') => {
    const image = detail
      .getByRole('listitem')
      .filter({ hasText: name })
      .locator('img[alt=""]')

    await expect(image).toHaveAttribute(
      'src',
      `/tracker-art/contact-${avatar}.svg`,
    )

    await expect(image).toBeVisible()
    await image.evaluate((element: HTMLImageElement) => element.decode())
  }

  await openContacts()
  await expectAvatar(lin.name, 'woman')
  await edit.click()
  await expect(woman).toBeChecked()
  await expect(save).toBeDisabled()
  await woman.press('ArrowRight')
  await expect(man).toBeChecked()
  await expect(save).toBeEnabled()
  await detail.getByRole('button', { name: '取消', exact: true }).click()
  await expect(edit).toBeFocused()
  await expectAvatar(lin.name, 'woman')
  expect(writes).toEqual([])

  await edit.click()
  await expect(woman).toBeChecked()
  await expect(save).toBeDisabled()
  await man.press('Space')
  await expect(man).toBeChecked()
  await save.click()
  await expect(edit).toBeFocused()
  await expectAvatar(lin.name, 'man')

  expect(writes).toEqual([
    {
      p_job_id: job.id,
      p_expected: { contacts: [lin, other] },
      p_patch: { contacts: [{ ...lin, avatar: 'man' }, other] },
    },
  ])

  await page.reload()
  await openContacts()
  await expectAvatar(lin.name, 'man')
  await expectAvatar(other.name, 'woman')
  await edit.click()
  await expect(man).toBeChecked()
  await expect(save).toBeDisabled()
})
