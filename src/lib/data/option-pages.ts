import { createStore } from 'zustand/vanilla'

interface OptionPage<T> {
  items: T[] | null
  error: boolean
}

export function createOptionPages<T>() {
  const store = createStore(() => new Map<string, OptionPage<T>>())

  async function load(key: string, read: () => Promise<T[]>, retry = false) {
    const previous = store.getState().get(key)

    if (previous && !(retry && previous.error)) return

    const pending: OptionPage<T> = { items: null, error: false }
    const pages = new Map(store.getState())

    store.setState(pages.set(key, pending), true)

    let page: OptionPage<T>

    try {
      page = { items: await read(), error: false }
    } catch {
      page = { items: null, error: true }
    }

    if (store.getState().get(key) !== pending) return

    const next = new Map(store.getState()).set(key, page)

    for (const [id, result] of next) {
      if (next.size <= 32) break
      if (id !== key && (result.error || result.items)) next.delete(id)
    }

    store.setState(next, true)
  }

  function clear(target?: string) {
    const pages = store.getState()

    const next =
      target === undefined
        ? new Map<string, OptionPage<T>>()
        : new Map([...pages].filter(([key]) => JSON.parse(key)[2] !== target))

    if (next.size !== pages.size) store.setState(next, true)
  }

  return { store, load, clear }
}

export function optionPageKey(
  owner: string | undefined,
  revision: number,
  target: string,
  keyword: string,
  page: number,
  order: 'name' | 'recent' = 'name',
) {
  // 有关键词时两个入口都按匹配度排序，空搜索的默认顺序不同。
  return JSON.stringify([
    owner,
    revision,
    target,
    keyword,
    page,
    keyword ? 'match' : order,
  ])
}
