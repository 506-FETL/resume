import { ResumeNotFoundError } from '../../contracts/identity'
import type { IDBPObjectStore } from 'idb'
import { getDB, type ResumeDB } from './storage/database'
import {
  getOrderedOfflineResumeIds,
  readOrderedResumeIds,
} from './ordered-keys'
import { openResumeRead } from './read-model'

type ResumeStore = IDBPObjectStore<ResumeDB, ['resumes'], 'resumes', 'readonly'>

export async function readOfflineOption(store: ResumeStore, id: string) {
  const range = IDBKeyRange.bound([id], [id, []])
  const cursor = await store.index('option_metadata').openKeyCursor(range)

  if (cursor) {
    const [resume_id, display_name, created_at, updated_at] = cursor.key

    return { resume_id, display_name, created_at, updated_at }
  }

  // 旧简历可能缺少日期或名称，只有这一条需要回退到正文记录。
  const row = await store.get(id)

  if (!row) return null

  const { resume_id, display_name, created_at, updated_at } = row

  return { resume_id, display_name, created_at, updated_at }
}

async function requireOption(store: ResumeStore, id: string) {
  const option = await readOfflineOption(store, id)

  if (!option) throw new ResumeNotFoundError()

  return {
    resume_id: id,
    display_name: option.display_name ?? '',
    created_at: option.created_at ?? '',
    updated_at: option.updated_at ?? '',
  }
}

export async function readOfflineResumeOption(id: string) {
  const tx = await openResumeRead()
  const item = await requireOption(tx.store, id)

  await tx.done

  return item
}

export async function readOfflineResumeOptionPage(
  offset: number,
  limit: number,
) {
  const tx = await openResumeRead()
  // 在同一快照中确定顺序并读取本页，下一页的首条仅取主键。
  const ids = await readOrderedResumeIds(tx.store, limit + 1, offset)

  const items = await Promise.all(
    ids.slice(0, limit).map((id) => requireOption(tx.store, id)),
  )

  await tx.done

  return { items, hasMore: ids.length > limit }
}

export async function getOfflineResumeOptions(limit: number) {
  const ids = await getOrderedOfflineResumeIds(limit)
  const db = await getDB()
  const tx = db.transaction('resumes')

  const options = await Promise.all(
    ids.map((id) => readOfflineOption(tx.store, id)),
  )

  await tx.done

  return options.filter((row) => row !== null)
}
