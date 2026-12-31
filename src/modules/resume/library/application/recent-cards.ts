const key = 'gresume:recent-cards:v1'
const lifetime = 5 * 60_000

export function clearRecentCards() {
  try {
    localStorage.removeItem(key)
  } catch {
    // 存储不可用时仍从服务器读取。
  }
}

export function readRecentCards(owner: string): unknown {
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
      saved.owner !== owner
    ) {
      clearRecentCards()

      return
    }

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
  } catch {
    clearRecentCards()
  }
}
