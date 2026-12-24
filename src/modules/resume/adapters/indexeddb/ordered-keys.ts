import type { IDBPObjectStore } from 'idb'
import { getDB, type ResumeDB } from './storage/database'

type ResumeStore = IDBPObjectStore<ResumeDB, ['resumes'], 'resumes', 'readonly'>

export async function getOrderedOfflineResumeIds(limit?: number, offset = 0) {
  const db = await getDB()
  const tx = db.transaction('resumes')
  const ids = await readOrderedResumeIds(tx.store, limit, offset)

  await tx.done

  return ids
}

export async function readOrderedResumeIds(
  store: ResumeStore,
  limit?: number,
  offset = 0,
) {
  const updated = store.index('updated_at')
  const dated = IDBKeyRange.lowerBound('', true)

  if (limit === undefined || !Number.isInteger(limit) || limit < 0) {
    const [keys, total] = await Promise.all([
      updated.getAllKeys(dated),
      store.count(),
    ])

    keys.reverse()

    if (keys.length === total)
      return limit === undefined ? keys : keys.slice(0, limit)

    const known = new Set(keys)
    const all = await store.getAllKeys()

    return keys
      .concat(all.reverse().filter((id) => !known.has(id)))
      .slice(0, limit)
  }

  const ids: string[] = []

  if (limit <= 0) return ids

  let cursor = await updated.openKeyCursor(dated, 'prev')

  if (cursor && offset) cursor = await cursor.advance(offset)

  while (cursor) {
    ids.push(cursor.primaryKey)

    if (ids.length === limit) return ids

    cursor = await cursor.continue()
  }

  // 旧记录缺少更新时间时排在所有有效日期之后，主键倒序补到本批上限。
  const [datedCount, total] = await Promise.all([
    updated.count(dated),
    store.count(),
  ])

  if (datedCount === total) return ids

  const known = new Set(offset ? await updated.getAllKeys(dated) : ids)
  let skip = Math.max(0, offset - datedCount)
  let fallback = await store.openKeyCursor(null, 'prev')

  while (fallback) {
    if (!known.has(fallback.primaryKey)) {
      if (skip > 0) skip -= 1
      else ids.push(fallback.primaryKey)
    }
    if (ids.length === limit) break

    fallback = await fallback.continue()
  }

  return ids
}
