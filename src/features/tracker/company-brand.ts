const aliases: Record<string, string> = {
  '腾讯|腾讯科技|tencent': 'tencent.com',
  '字节跳动|字节|bytedance': 'bytedance.com',
  '迈瑞|迈瑞医疗|mindray': 'mindray.com',
  '美团|meituan': 'meituan.com',
  '小米|小米集团|xiaomi': 'xiaomi.com',
  '阿里巴巴|阿里|alibaba': 'alibaba.com',
  '百度|baidu': 'baidu.com',
  '华为|huawei': 'huawei.com',
  '京东|京东集团|jd': 'jd.com',
  '网易|netease': 'netease.com',
  '快手|kuaishou': 'kuaishou.com',
  '小红书|xiaohongshu': 'xiaohongshu.com',
  '比亚迪|byd': 'byd.com',
  '大疆|大疆创新|dji': 'dji.com',
  '哔哩哔哩|bilibili': 'bilibili.com',
  '微软|microsoft': 'microsoft.com',
  '谷歌|google': 'google.com',
  '苹果|apple': 'apple.com',
  'amazon|亚马逊': 'amazon.com',
  github: 'github.com',
  notion: 'notion.so',
  figma: 'figma.com',
  openai: 'openai.com',
}

const domains = new Map(
  Object.entries(aliases).flatMap(([names, domain]) =>
    names.split('|').map((name) => [name, domain] as const),
  ),
)

export function knownDomain(company: string) {
  return domains.get(company.trim().toLowerCase())
}

export function parseDomain(input: string) {
  const value = input
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/$/, '')

  return value.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(value)
    ? value
    : null
}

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
