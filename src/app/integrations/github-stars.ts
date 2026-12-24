import supabase from '@/lib/transport/supabase/client'

// GitHub star 计数只读取服务端维护的应用仓库缓存。
export interface GithubStars {
  repo: string
  stars: number
  fetchedAt: string
  stale: boolean
}

interface RawGithubStars {
  repo: string
  stars: number
  fetched_at: string
  stale: boolean
}

const cacheKey = 'gresume:github-stars:v1'

function parseStars(data: unknown): GithubStars | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null

  const raw = data as Partial<RawGithubStars>

  if (
    raw.repo !== '506-fetl/resume' ||
    !Number.isSafeInteger(raw.stars) ||
    Number(raw.stars) < 0 ||
    typeof raw.fetched_at !== 'string' ||
    typeof raw.stale !== 'boolean'
  ) {
    return null
  }

  return {
    repo: raw.repo,
    stars: Number(raw.stars),
    fetchedAt: raw.fetched_at,
    stale: raw.stale,
  }
}

// 公开星标跨标签短期复用，避免每次直达都与工作台列表争用连接。
export async function getGithubStars(): Promise<GithubStars | null> {
  try {
    const raw = localStorage.getItem(cacheKey)

    if (raw) {
      const { at, data } = JSON.parse(raw)
      const age = Date.now() - at
      const cached = parseStars(data)

      if (cached && age >= 0 && age < 300000) return cached
    }
  } catch {
    // 存储不可用时仍能正常读取。
  }

  const { data, error } = await supabase.rpc('get_app_github_stars')

  if (error) throw error

  const stars = parseStars(data)

  if (stars) {
    try {
      localStorage.setItem(
        cacheKey,
        JSON.stringify({
          at: Date.now(),
          data: {
            repo: stars.repo,
            stars: stars.stars,
            fetched_at: stars.fetchedAt,
            stale: stars.stale,
          },
        }),
      )
    } catch {
      // 缓存失败不影响已返回的数字。
    }
  }

  return stars
}
