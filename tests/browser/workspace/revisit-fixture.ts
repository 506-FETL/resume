import { expect, type Page } from '@playwright/test'
import { ownerId, signIn } from '../../support/playwright/auth'
import { setupNetwork } from '../../support/playwright/network'

export const endpoint = 'https://p0.invalid/rest/v1/'

export const row = {
  resume_id: '00000000-0000-4000-8000-000000000010',
  type: 'default',
  display_name: '前端开发',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-05T00:00:00Z',
  parent_resume_id: null,
  template_binding: {
    source: 'official',
    templateId: 'default',
    templateVersion: 3,
  },
}

export async function prepare(
  page: Page,
  baseURL: string | undefined,
  wait?: Promise<void>,
  signedIn = true,
) {
  if (signedIn) await signIn(page)

  await setupNetwork(page, baseURL)
  await page.routeWebSocket('**/*', () => {})

  await page.route(endpoint + '**', async (r) => {
    const u = new URL(r.request().url())
    const name = u.pathname.split('/').at(-1)

    if (name?.startsWith('official_resume_template_')) return r.fallback()
    if (name === 'dashboard_resume_cards') {
      await wait

      return r.fulfill({
        json: wait ? [] : [row],
        headers: {
          'content-range': wait ? '*/0' : '0-0/6',
          'access-control-expose-headers': 'content-range',
        },
      })
    }
    if (name === 'resume_config') {
      expect(u.searchParams.get('user_id')).toBe('eq.' + ownerId)
      expect(u.searchParams.get('resume_id')).toBe('eq.' + row.resume_id)

      return r.fulfill({
        json: [
          {
            ...row,
            basics: { name: '测试' },
            self_evaluation: { content: '未持久化的正文' },
          },
        ],
      })
    }
    if (name === 'get_app_github_stars')
      return r.fulfill({
        json: {
          repo: '506-fetl/resume',
          stars: 43,
          fetched_at: '2026-12-21T00:00:00Z',
          stale: false,
        },
      })

    return r.fulfill({ status: 503, json: { message: '测试统计失败' } })
  })
}
