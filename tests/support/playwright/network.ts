import type { Page } from '@playwright/test'
import { serveTemplate } from './template'

export async function setupNetwork(page: Page, baseURL?: string) {
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === baseURL
      ? route.continue()
      : route.abort(),
  )

  await serveTemplate(page)
}
