import { knownDomain, parseDomain } from '../domain/process/company-brand'

export function brandClientId() {
  return import.meta.env.VITE_BRANDFETCH_CLIENT_ID?.trim()
}

export function companyImage(company: string, logo?: string | null) {
  if (logo && !logo.startsWith('domain:')) {
    if (/^https:\/\/|^data:image\/(webp|png|jpeg);base64,|^\/(?!\/)/.test(logo))
      return logo

    return null
  }

  const domain = logo ? parseDomain(logo.slice(7)) : knownDomain(company)
  const client = brandClientId()

  return domain && client
    ? 'https://cdn.brandfetch.io/domain/' +
        domain +
        '/w/128/h/128/fallback/404/icon.png?c=' +
        encodeURIComponent(client)
    : null
}

export interface BrandMatch {
  name: string
  domain: string
  icon: string | null
}

export async function searchBrands(query: string, signal: AbortSignal) {
  const client = brandClientId()
  const name = query.trim()

  if (!client || !name || name.length > 200 || /^\.+$/.test(name)) return []

  const response = await fetch(
    'https://api.brandfetch.io/v2/search/' +
      encodeURIComponent(name) +
      '?c=' +
      encodeURIComponent(client),
    { signal, credentials: 'omit', referrerPolicy: 'origin' },
  )

  if (!response.ok) throw new Error('暂时无法搜索公司标志')

  const payload: unknown = await response.json()

  if (!Array.isArray(payload)) throw new Error('公司搜索结果无效')

  const matches = new Map<string, BrandMatch>()

  for (const item of payload) {
    if (typeof item?.domain !== 'string' || typeof item.name !== 'string')
      continue

    const domain = parseDomain(item.domain)

    if (!domain || !item.name.trim() || matches.has(domain)) continue

    matches.set(domain, {
      name: item.name.trim(),
      domain,
      icon:
        typeof item.icon === 'string' &&
        item.icon.startsWith('https://cdn.brandfetch.io/')
          ? item.icon
          : null,
    })

    if (matches.size === 5) break
  }

  return [...matches.values()]
}
