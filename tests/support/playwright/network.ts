import type { Page } from '@playwright/test'
import { serveTemplate } from './template'

export async function setupNetwork(page: Page, baseURL?: string) {
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === baseURL
      ? route.continue()
      : route.abort(),
  )

  await page.route('https://p0.invalid/rest/v1/ai_connections?*', (route) =>
    route.fulfill({ json: [] }),
  )

  await serveTemplate(page)
}
