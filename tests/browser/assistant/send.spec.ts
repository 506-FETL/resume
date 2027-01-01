import { test, expect } from '../../support/playwright/test'
import { setupNetwork } from '../../support/playwright/network'
import { signIn, ownerId } from '../../support/playwright/auth'

test('提问被拒后能修改再发，断线后手动重试复用消息编号', async ({
  page,
  baseURL,
}) => {
  await signIn(page)
  await setupNetwork(page, baseURL)

  const api = 'https://p0.invalid/rest/v1/'

  const writes: {
    p_message_id: string
    p_parts: unknown[]
  }[] = []

  await page.route(api + 'experience_sources?*', (route) =>
    route.fulfill({ json: [] }),
  )

  await page.route(api + 'ai_conversations?*', (route) => {
    expect(route.request().method()).toBe('GET')

    return route.fulfill({ json: [] })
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
  await expect(page.getByText('消息未发送，已保留在队列')).toBeVisible()
  expect(writes).toHaveLength(1)

  await edit.click()

  const draft = page.getByRole('textbox', { name: '编辑排队消息' })

  await expect(draft).toHaveValue('原提问')
  await draft.fill('修改后的提问')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(edit).toBeFocused()
  await expect(page.getByText('原提问', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '立即发送这条消息' }).click()

  await expect.poll(() => writes.length).toBe(2)
  await expect(edit).toBeEnabled()
  expect(writes[1].p_message_id).not.toBe(writes[0].p_message_id)

  expect(writes[1].p_parts[0]).toMatchObject({
    type: 'text',
    text: '修改后的提问',
  })

  await page.getByRole('button', { name: '立即发送这条消息' }).click()
  await expect.poll(() => writes.length).toBe(3)
  expect(writes[2].p_message_id).toBe(writes[1].p_message_id)
})

test('恢复保存的会话不掩盖侧栏加载失败，重试只刷新列表', async ({
  page,
  baseURL,
}) => {
  const id = '10000000-0000-4000-8000-000000000004'
  const now = new Date().toISOString()

  const current = {
    id,
    title: '上次会话',
    user_id: ownerId,
    created_at: now,
    updated_at: now,
    resume_id: null,
  }

  await signIn(page)
  await setupNetwork(page, baseURL)

  await page.addInitScript(
    ({ id, user }) =>
      localStorage.setItem('gresume:assistant:last-conversation:' + user, id),
    { id, user: ownerId },
  )

  let failed = true
  let lists = 0
  let reads = 0
  let release!: () => void

  const wait = new Promise<void>((resolve) => {
    release = resolve
  })

  await page.route(
    'https://p0.invalid/rest/v1/ai_conversations?*',
    async (route) => {
      if (new URL(route.request().url()).searchParams.has('id')) {
        reads++
        await wait

        return route.fulfill({
          json: [
            {
              ...current,
              ai_messages: [
                {
                  id: 'q',
                  role: 'user',
                  user_id: ownerId,
                  conversation_id: id,
                  parts: [{ type: 'text', text: '待修改的问题' }],
                  created_at: now,
                  revision: 0,
                },
              ],
            },
          ],
        })
      }
      if (failed)
        return route.fulfill({ status: 400, json: { message: '暂不可用' } })

      lists++

      return route.fulfill({
        json: [
          current,
          {
            ...current,
            id: '10000000-0000-4000-8000-000000000005',
            title: '另一条历史会话',
          },
        ],
      })
    },
  )

  await page.goto('/assistant')
  await page.getByRole('button', { name: /切换对话/ }).click()

  const failure = page.getByText('对话列表加载失败')

  await expect(failure).toBeVisible()
  release()
  await expect(page.getByText('待修改的问题')).toBeVisible()
  await expect(failure).toBeVisible()
  failed = false
  await page.getByRole('button', { name: '重试', exact: true }).click()

  await expect(
    page.getByRole('button', { name: '另一条历史会话', exact: true }),
  ).toBeVisible()

  await expect(failure).toHaveCount(0)

  await expect(
    page.getByRole('button', { name: '切换对话：上次会话' }),
  ).toBeVisible()

  expect(reads).toBe(1)
  expect(lists).toBe(1)
})
