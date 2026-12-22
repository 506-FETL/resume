import type { IDBPObjectStore } from 'idb'
import {
  getDB,
  type ResumeDB,
} from '@/modules/resume/adapters/indexeddb/storage/database'

export interface OfflineResumeLibraryIndex {
  all: string[]
  roots: string[]
  variants: string[]
  pending: string[]
  variantCount: number
}

type ResumeStore = IDBPObjectStore<ResumeDB, ['resumes'], 'resumes', 'readonly'>

export async function getOrderedOfflineResumeIds(limit?: number, offset = 0) {
  const db = await getDB()
  const tx = db.transaction('resumes')
  const ids = await readOrderedResumeIds(tx.store, limit, offset)

  await tx.done

  return ids
}

async function readOrderedResumeIds(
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

async function readSearchField(
  store: ResumeStore,
  field: 'display_name' | 'description',
) {
  const values = new Map<string, string>()
  let cursor = await store.index(field).openKeyCursor()

  while (cursor) {
    values.set(cursor.primaryKey, cursor.key.toLowerCase())
    cursor = await cursor.continue()
  }

  return values
}

async function readSearchFields(store: ResumeStore) {
  // 两个游标交错推进会打断浏览器的连续预取。
  const names = await readSearchField(store, 'display_name')
  const descriptions = await readSearchField(store, 'description')

  return { names, descriptions }
}

async function readSearchIndex() {
  const db = await getDB()
  const tx = db.transaction('resumes')

  const [ids, fields] = await Promise.all([
    readOrderedResumeIds(tx.store),
    readSearchFields(tx.store),
    tx.done,
  ])

  return { ids, ...fields }
}

export function createOfflineResumeSearch() {
  let index: ReturnType<typeof readSearchIndex> | undefined

  return async (query: string) => {
    // 只在首次搜索时读索引键，避免批量读取包含简历正文的记录。
    index ??= readSearchIndex().catch((error) => {
      index = undefined

      throw error
    })

    const { ids, names, descriptions } = await index

    return ids.filter(
      (id) =>
        names.get(id)?.includes(query) || descriptions.get(id)?.includes(query),
    )
  }
}

export async function getOfflineResumeLibraryGroups() {
  const db = await getDB()
  const tx = db.transaction('resumes')
  const groups = await readGroups(tx.store)

  await tx.done

  return groups
}

export type OfflineResumeLibraryGroups = Awaited<
  ReturnType<typeof getOfflineResumeLibraryGroups>
>

async function readGroups(store: ResumeStore) {
  const status = store.index('derived_status')

  const [total, parentIds, readyIds, generating, failed] = await Promise.all([
    store.count(),
    store.index('parent_resume_id').getAllKeys(),
    status.getAllKeys('ready'),
    status.getAllKeys('generating'),
    status.getAllKeys('failed'),
  ])

  const parents = new Set(parentIds)
  const ready = new Set(readyIds.filter((id) => parents.has(id)))
  const pending = new Set([...generating, ...failed])

  return {
    parents,
    ready,
    pending,
    counts: {
      all: total,
      roots: total - parents.size,
      variants: parents.size,
      readyVariants: ready.size,
      pending: pending.size,
    },
  }
}

export async function getOfflineResumeLibraryIndex(
  search = '',
  groups = getOfflineResumeLibraryGroups(),
  find = createOfflineResumeSearch(),
): Promise<OfflineResumeLibraryIndex> {
  const [visible, { parents, ready, pending }] = await Promise.all([
    search ? find(search) : getOrderedOfflineResumeIds(),
    groups,
  ])

  const roots = visible.filter((id) => !parents.has(id))

  return {
    all: visible,
    roots,
    variants: visible.filter((id) => ready.has(id)),
    pending: visible.filter((id) => pending.has(id)),
    variantCount: visible.length - roots.length,
  }
}
