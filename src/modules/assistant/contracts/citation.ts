import { z } from 'zod'
import type { FileViewTarget } from './types'

export interface CitationTarget extends FileViewTarget {
  sourceId: string
  versionId: string
  blockId?: string
  quote?: string
}

export interface CitationLinks {
  href(target: CitationTarget): string
  // 外站或普通链接由 Markdown 处理。格式不正确的同源出处必须显示为不可定位。
  parse(href: string): CitationTarget | null | undefined
}

const citationSchema = z.object({
  sourceId: z.string().uuid(),
  versionId: z.string().uuid(),
  blockId: z.string().min(1).max(120).optional(),
  page: z.coerce.number().int().positive().optional(),
  sheet: z.string().min(1).max(128).optional(),
  quote: z.string().min(1).max(2400).optional(),
})

export function citationPath(target: CitationTarget) {
  const params = new URLSearchParams({
    sourceId: target.sourceId,
    versionId: target.versionId,
  })

  if (target.blockId) params.set('blockId', target.blockId)
  if (target.page) params.set('page', String(target.page))
  if (target.sheet) params.set('sheet', target.sheet)
  if (target.quote) params.set('quote', target.quote)

  return '/experience?' + params
}

export function createCitationLinks(base: string): CitationLinks {
  const origin = new URL(base).origin

  return {
    href: (target) => new URL(citationPath(target), origin).href,
    parse(href) {
      let url: URL

      try {
        url = new URL(href, base)
      } catch {
        return
      }

      if (url.origin !== origin || url.pathname !== '/experience') return
      if (
        !['sourceId', 'versionId', 'blockId'].some((key) =>
          url.searchParams.has(key),
        )
      )
        return

      const parsed = citationSchema.safeParse(
        Object.fromEntries(url.searchParams),
      )

      return parsed.success ? parsed.data : null
    },
  }
}
