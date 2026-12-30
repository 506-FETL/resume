import supabase from '@/lib/transport/supabase/client'

const cacheKey = 'gresume:github-stars:v1'

function parseStars(data: unknown) {
  if (!data || typeof data !== 'object') return null

  const { repo, stars } = data as { repo?: string; stars?: number }

  return repo === '506-fetl/resume' &&
    typeof stars === 'number' &&
    Number.isSafeInteger(stars) &&
    stars >= 0
    ? { stars }
    : null
}

// 公开星标跨标签短期复用，避免每次直达都与工作台列表争用连接。
export async function getGithubStars() {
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
      localStorage.setItem(cacheKey, JSON.stringify({ at: Date.now(), data }))
    } catch {
      // 缓存失败不影响已返回的数字。
    }
  }

  return stars
}
