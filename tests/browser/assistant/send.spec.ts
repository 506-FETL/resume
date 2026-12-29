import { test, expect } from '../../support/playwright/test'
import { setupNetwork } from '../../support/playwright/network'
import { signIn } from '../../support/playwright/auth'

test('提问被拒后能修改再发，断线时只核对原消息', async ({ page, baseURL }) => {
  await signIn(page)
  await setupNetwork(page, baseURL)

  const api = 'https://p0.invalid/rest/v1/'

  const writes: {
    p_message_id: string
    p_check_only: boolean
    p_parts: unknown[]
  }[] = []

  await page.route(api + 'experience_sources?*', (route) =>
    route.fulfill({ json: [] }),
  )

  await page.route(api + 'ai_conversations?*', (route) => {
    const request = route.request()

    return route.fulfill({
      json:
        request.method() === 'POST'
          ? {
              ...request.postDataJSON(),
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            }
          : [],
    })
  })

  await page.route(api + 'rpc/write_ai_message', (route) => {
    writes.push(route.request().postDataJSON())

    if (writes.length > 1) return route.abort()

    return route.fulfill({
      status: 400,
      json: { code: '22023', message: 'invalid_message' },
    })
  })

  await page.goto('/assistant')

  const composer = page.locator('[data-composer] textarea')

  await composer.fill('原提问')
  await page.getByRole('button', { name: '发送消息', exact: true }).click()

  const edit = page.getByRole('button', { name: '编辑排队消息' })

  await expect(edit).toBeEnabled()
  await expect(page.getByText('消息内容无效，请修改后发送。')).toBeVisible()
  expect(writes.map((call) => call.p_check_only)).toEqual([false])

  await edit.click()

  const draft = page.getByRole('textbox', { name: '编辑排队消息' })

  await expect(draft).toHaveValue('原提问')
  await draft.fill('修改后的提问')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.getByRole('button', { name: '立即发送这条消息' }).click()

  await expect(edit).toBeDisabled()
  expect(writes.map((call) => call.p_check_only)).toEqual([false, false, true])

  expect(writes[1].p_parts[0]).toMatchObject({
    type: 'text',
    text: '修改后的提问',
  })

  expect(writes[2].p_message_id).toBe(writes[1].p_message_id)
})
