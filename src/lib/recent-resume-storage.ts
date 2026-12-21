const key = 'gresume:recent-cards:v1'
const lifetime = 5 * 60_000
let expiry: ReturnType<typeof setTimeout> | undefined

export function clearRecentCards() {
  clearTimeout(expiry)

  try {
    localStorage.removeItem(key)
  } catch {
    // 存储不可用时仍从服务器读取。
  }
}

function expireAt(at: number) {
  clearTimeout(expiry)

  expiry = setTimeout(
    () => {
      // 其他标签可能已经换成更新的记录，过期时重新检查。
      readRecentCards()
    },
    Math.max(0, at + lifetime - Date.now()),
  )
}

export function readRecentCards(owner?: string): unknown {
  try {
    const raw = localStorage.getItem(key)

    if (!raw) return

    const saved = JSON.parse(raw)
    const at = saved?.at
    const age = Date.now() - at

    if (
      !Number.isSafeInteger(at) ||
      age < 0 ||
      age >= lifetime ||
      (owner && saved.owner !== owner)
    ) {
      clearRecentCards()

      return
    }

    expireAt(at)

    return saved.items
  } catch {
    clearRecentCards()
  }
}

export function writeRecentCards(owner: string, items: unknown[]) {
  if (!items.length) return clearRecentCards()

  const at = Date.now()

  try {
    localStorage.setItem(key, JSON.stringify({ owner, at, items }))
    expireAt(at)
  } catch {
    clearRecentCards()
  }
}
