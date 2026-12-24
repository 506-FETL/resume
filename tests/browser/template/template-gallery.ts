import type { Page } from '@playwright/test'
import { setupNetwork } from '../../support/playwright/network'
import { signIn } from '../../support/playwright/auth'
import { createHash } from 'node:crypto'

export const pixel = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)

export const image = {
  hash: createHash('sha256').update(pixel).digest('hex'),
  width: 1,
  height: 1,
  mimeType: 'image/png',
  byteLength: pixel.length,
}

function entry(i: number) {
  return {
    template_id: i ? 'paper-' + i : 'default',
    current_version: 3,
    name: i === 0 ? '验收模板' : '纸样 ' + i,
    description: '示例排版 ' + i,
    style: i === 3 ? '创意' : '简约',
    layout: i % 2 ? '双栏' : '单栏',
    default_example: { exampleId: 'graduate', version: 1 },
    card_asset: image,
    default_asset: image,
  }
}

export async function gallery(
  page: Page,
  baseURL?: string,
  nextPage?: Promise<void>,
) {
  await setupNetwork(page, baseURL)
  await signIn(page)

  const rows = Array.from({ length: 18 }, (_, i) => entry(i))
  const offsets: number[] = []
  const details: string[] = []
  let fail = false

  page.on('request', (r) => {
    if (/official_resume_template_(catalog|versions)/.test(r.url()))
      details.push(r.url())
  })

  await page.route('**/rpc/official_resume_template_facets*', (route) =>
    route.fulfill({
      json: { styles: ['简约', '创意'], layouts: ['单栏', '双栏'] },
    }),
  )

  await page.route('**/official_template_card_summaries?*', async (route) => {
    const q = new URL(route.request().url()).searchParams
    const offset = Number(q.get('offset'))

    offsets.push(offset)

    if (offset > 0 && nextPage) await nextPage
    if (fail) return route.fulfill({ status: 503, json: [] })

    const hits = rows.filter(
      (row) =>
        (!q.has('style') || 'eq.' + row.style === q.get('style')) &&
        (!q.has('layout') || 'eq.' + row.layout === q.get('layout')),
    )

    return route.fulfill({
      json: hits.slice(offset, offset + Number(q.get('limit'))),
    })
  })

  return {
    offsets,
    details,
    rows,
    fail: (value: boolean) => {
      fail = value
    },
  }
}
