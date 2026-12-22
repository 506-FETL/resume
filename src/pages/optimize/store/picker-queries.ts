import {
  getDB,
  type ResumeDB,
} from '@/modules/resume/adapters/indexeddb/storage/database'
import { readOfflineOption } from '@/modules/resume/adapters/indexeddb/queries'
import { getOrderedOfflineResumeIds } from '@/modules/library/adapters/indexeddb/library-index'
import type { IDBPObjectStore } from 'idb'
import { ResumeNotFoundError } from '@/modules/resume/domain/identity'
import {
  type AtsResumeOption,
  readAtsResumeLabel,
  readCloudAtsResumePage,
} from '@/modules/optimization/adapters/ats-picker'

export {
  readMissingOptionScores,
  type OptionScore,
  type AtsResumeOption,
} from '@/modules/optimization/adapters/ats-picker'

export type ResumeSource = 'online' | 'offline'

type ResumeStore = IDBPObjectStore<ResumeDB, ['resumes'], 'resumes', 'readonly'>

const PAGE_SIZE = 10

async function readLocalOption(
  store: ResumeStore,
  id: string,
): Promise<AtsResumeOption> {
  const row = await readOfflineOption(store, id)

  if (!row) throw new ResumeNotFoundError()

  return {
    resume_id: id,
    display_name: row.display_name ?? '',
    created_at: row.created_at ?? '',
    updated_at: row.updated_at ?? '',
    report: null,
  }
}

export async function readSelectedResumeOption(
  id: string,
  source: ResumeSource,
  owner: string | null,
) {
  if (source === 'offline') {
    const db = await getDB()

    return readLocalOption(db.transaction('resumes').store, id)
  }

  if (!owner) throw new Error('用户未登录')

  return readAtsResumeLabel(id, owner)
}

async function readLocalPage(offset: number) {
  const ids = await getOrderedOfflineResumeIds(PAGE_SIZE + 1, offset)
  const db = await getDB()
  const tx = db.transaction('resumes')

  const items = await Promise.all(
    ids.slice(0, PAGE_SIZE).map((id) => readLocalOption(tx.store, id)),
  )

  return { items, hasMore: ids.length > PAGE_SIZE }
}

export async function readAtsResumePage(
  source: ResumeSource,
  owner: string | null,
  offset: number,
) {
  if (source === 'offline') return readLocalPage(offset)
  if (!owner) return { items: [], hasMore: false }

  return readCloudAtsResumePage(owner, offset, PAGE_SIZE)
}
