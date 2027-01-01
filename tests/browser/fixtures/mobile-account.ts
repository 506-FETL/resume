import type { Page } from '@playwright/test'
import { setupNetwork } from '../../support/playwright/network'
import { signIn } from '../../support/playwright/auth'

export const rest = 'https://p0.invalid/rest/v1'

export async function prepareMobileAccount({
  page,
  baseURL,
}: {
  page: Page
  baseURL?: string
}) {
  await setupNetwork(page, baseURL)
  await signIn(page)

  await page.setViewportSize({ width: 390, height: 844 })
}
