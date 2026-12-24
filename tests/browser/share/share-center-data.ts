import type { Page } from '@playwright/test'
import { ownerId, signIn } from '../../support/playwright/auth'
import { setupNetwork } from '../../support/playwright/network'

const rest = 'https://p0.invalid/rest/v1'
const day = 86400000

export function makeLink(
  index: number,
  label: string,
  group = 1,
  title = '全栈开发',
) {
  const created = new Date(Date.now() - (10 + index) * day).toISOString()
  const id = '00000000-0000-4000-8000-' + String(index).padStart(12, '0')
  const views = [92, 16, 3, 0, 27, 8][index - 1] ?? 0

  return {
    id,
    user_id: ownerId,
    resume_id: '00000000-0000-4000-9000-' + String(group).padStart(12, '0'),
    token: 'sample00-preview-link-' + id.slice(-7),
    label,
    is_active: true,
    settings_revision: 1,
    archived_at: null as string | null,
    expires_at: null as string | null,
    has_password: false,
    purpose: null as string | null,
    show_phone: true,
    show_email: true,
    allow_comments: true,
    view_count: views,
    last_viewed_at: views
      ? new Date(Date.now() - (index === 1 ? 7 : 1) * day).toISOString()
      : null,
    created_at: created,
    updated_at: created,
    current_release_id: id,
    current_release: {
      id,
      release_no: 1,
      display_name: title,
      created_at: created,
      source_kind: index === 2 ? 'history' : 'current',
      source_version_no: 3,
      source_version_id: 3,
      source_version_label: '投递版',
      source_version_created_at: created,
    },
    version_id: 1,
    version: { id: 1, document_revision: 1 },
    group_title: title,
  }
}

export async function serveLinks(
  page: Page,
  baseURL: string | undefined,
  links: ReturnType<typeof makeLink>[],
) {
  await setupNetwork(page, baseURL)
  await signIn(page)

  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          sessionStorage.setItem('copied', text)
        },
      },
    })

    window.open = (url) => {
      sessionStorage.setItem('preview', String(url))

      return null
    }
  })

  const calls = {
    cards: 0,
    stats: 0,
    options: 0,
    reads: [] as { token: string; refresh: boolean }[],
    failStats: false,
    failList: false,
  }

  await page.route('https://p0.invalid/functions/v1/resume-share*', (route) => {
    calls.reads.push(route.request().postDataJSON())

    return route.fulfill({ status: 404, json: { unavailable: true } })
  })

  const status = (link: ReturnType<typeof makeLink>) => {
    if (link.archived_at) return 'archived'
    if (link.expires_at && Date.parse(link.expires_at) < Date.now())
      return 'expired'

    return link.is_active ? 'active' : 'inactive'
  }

  const matching = ({
    p_keyword,
    p_resume_ids,
  }: {
    p_keyword: string
    p_resume_ids: string[]
  }) =>
    links.filter(
      (link) =>
        link.label.includes(p_keyword || '') &&
        (!p_resume_ids?.length || p_resume_ids.includes(link.resume_id)),
    )

  await page.route(rest + '/**', (route) => route.fulfill({ json: [] }))

  await page.route(rest + '/rpc/inspect_share_creation', (route) =>
    route.fulfill({ json: { phase: 'none' } }),
  )

  await page.route(rest + '/rpc/acknowledge_share_creation', (route) =>
    route.fulfill({ status: 204 }),
  )

  await page.route(rest + '/rpc/get_app_github_stars', (route) =>
    route.fulfill({ json: null }),
  )

  await page.route(rest + '/rpc/get_share_management_summary', (route) => {
    calls.stats++

    if (calls.failStats)
      return route.fulfill({ status: 400, json: { message: '统计暂时不可用' } })

    const results = matching(route.request().postDataJSON())

    const counts = {
      all: results.length,
      active: 0,
      inactive: 0,
      expired: 0,
      archived: 0,
    }

    for (const link of results) counts[status(link)]++

    return route.fulfill({
      json: {
        hasResumes: true,
        overview: {
          total: links.length,
          active: links.filter((link) => status(link) === 'active').length,
          views: links.reduce((count, link) => count + link.view_count, 0),
        },
        counts,
        nextExpiry: null,
      },
    })
  })

  await page.route(rest + '/rpc/get_share_management_cards', (route) => {
    calls.cards++

    if (calls.failList)
      return route.fulfill({ status: 400, json: { message: '分享加载失败' } })

    const query = route.request().postDataJSON()

    const results = matching(query).filter(
      (link) => query.p_status === 'all' || query.p_status === status(link),
    )

    return route.fulfill({
      json: results
        .slice((query.p_page - 1) * 20, query.p_page * 20)
        .map((link) => ({
          ...link,
          filtered_total: results.length,
          group_count: results.filter((row) => row.resume_id === link.resume_id)
            .length,
        })),
    })
  })

  await page.route(rest + '/rpc/get_share_resume_options', (route) => {
    calls.options++

    const names = new Map(links.map((row) => [row.resume_id, row.group_title]))

    return route.fulfill({
      json: Array.from(names, ([resume_id, display_name]) => ({
        resume_id,
        display_name,
      })),
    })
  })

  return calls
}
