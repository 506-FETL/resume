import type { Page } from '@playwright/test'
import { setupNetwork } from '../../../support/playwright/network'

export async function waitForAssistant(page: Page) {
  // 同名 DOM 元素也能通过 window 访问。账户加载完并挂好测试接口后才能调用。
  await page.waitForFunction(
    () =>
      typeof window.assistant?.createLocal === 'function' &&
      typeof window.assistant?.snapshot === 'function',
  )
}

export async function openAssistant(page: Page, baseURL?: string) {
  await setupNetwork(page, baseURL)
  await page.goto('/tests/browser/fixtures/assistant/assistant.html')
  await waitForAssistant(page)
}

export async function confirmChange(page: Page, id: string, content: string) {
  await page.evaluate(
    ({ id, content }) => window.assistant.propose(id, content),
    { id, content },
  )

  await page.getByRole('button', { name: '确认应用' }).click()

  return page.evaluate(() => window.assistant.result())
}

export async function signOutFromAssistant(page: Page) {
  await page.route('https://p0.invalid/auth/v1/logout*', (route) =>
    route.fulfill({ status: 204 }),
  )

  // 登录种子会在每次导航前重建，只接收实际退出订阅发起的整页跳转。
  await page.route('**/login', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>登录</title>' }),
  )

  await page.evaluate(() => window.assistant.signOut())
  await page.waitForURL('**/login')
}
