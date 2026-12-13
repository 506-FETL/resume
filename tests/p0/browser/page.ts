import type { Page } from '@playwright/test'
import { serveTemplate } from './template'

export const ownerId = '00000000-0000-4000-8000-000000000001'

export async function setupNetwork(page: Page, baseURL?: string) {
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === baseURL
      ? route.continue()
      : route.abort(),
  )

  await serveTemplate(page)
}

export async function openAssistant(page: Page, baseURL?: string) {
  await setupNetwork(page, baseURL)
  await page.goto('/tests/p0/browser/assistant.html')
  await page.waitForFunction(() => Boolean(window.assistant))
}

export async function signIn(page: Page) {
  await page.addInitScript((id) => {
    localStorage.setItem(
      'sb-p0-auth-token',
      JSON.stringify({
        access_token: 'p0.access.token',
        refresh_token: 'p0-refresh',
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        token_type: 'bearer',
        user: { id, aud: 'authenticated', app_metadata: {}, user_metadata: {} },
      }),
    )
  }, ownerId)
}

export async function confirmChange(page: Page, id: string, content: string) {
  await page.evaluate(
    ({ id, content }) => window.assistant.propose(id, content),
    { id, content },
  )

  await page.getByRole('button', { name: '确认应用' }).click()

  return page.evaluate(() => window.assistant.result())
}
