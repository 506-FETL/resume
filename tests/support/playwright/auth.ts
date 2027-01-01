import type { Page } from '@playwright/test'

export const ownerId = '00000000-0000-4000-8000-000000000001'

export async function signIn(page: Page) {
  return page.addInitScript((id) => {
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
