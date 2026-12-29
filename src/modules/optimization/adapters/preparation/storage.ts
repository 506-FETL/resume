import {
  isOfflineResumeId,
  offlineResumeId,
} from '@/modules/resume/contracts/identity'
import type { PreparationRecord } from '../../domain/preparation/types'
import {
  preparationDatabase as database,
  preparationScope,
} from '@/lib/data/preparation-database'

const listeners = new Set<() => void>()
let revision = 0

export function recordKey(resumeId: string, ownerId: string | null) {
  if (!isOfflineResumeId(resumeId) && !ownerId)
    throw new Error('请登录后读取这份简历的检查记录')

  return `${preparationScope(ownerId)}:${resumeId}`
}

export function notifyPreparationChange() {
  revision += 1
  listeners.forEach((listener) => listener())
}

export const subscribePreparation = (listener: () => void) => {
  listeners.add(listener)

  return () => listeners.delete(listener)
}

export const getPreparationRevision = () => revision

export async function findPreparation(
  resumeId: string,
  ownerId: string | null,
): Promise<PreparationRecord | null> {
  const key = recordKey(resumeId, ownerId)
  const db = await database()

  return (await db.get('records', key)) ?? null
}

export async function loadPreparation(
  resumeId: string,
  ownerId: string | null,
): Promise<PreparationRecord> {
  const key = recordKey(resumeId, ownerId)
  const db = await database()

  return (await db.get('records', key)) ?? { evidence: [], resolutions: {} }
}

export async function updatePreparation(
  resumeId: string,
  ownerId: string | null,
  update: (record: PreparationRecord) => PreparationRecord,
) {
  const key = recordKey(resumeId, ownerId)
  const db = await database()
  const tx = db.transaction('records', 'readwrite')

  await Promise.all([tx.done, write()])
  notifyPreparationChange()

  async function write() {
    const record: PreparationRecord = (await tx.store.get(key)) ?? {
      evidence: [],
      resolutions: {},
    }

    await tx.store.put(update(record), key)
  }
}

/** 未完成的派生使用可恢复的目标身份，刷新或网络结果未知时也不会再克隆。 */
export async function reserveDerivedPreparationId(
  key: string,
  offline: boolean,
) {
  const db = await database()
  const tx = db.transaction('drafts', 'readwrite')
  const storageKey = `derived:${key}`

  const existing: string | undefined = await tx.store.get(storageKey)

  if (existing) return { draftId: existing, newlyReserved: false }

  const draftId = offline
    ? offlineResumeId(crypto.randomUUID())
    : crypto.randomUUID()

  await tx.store.put(draftId, storageKey)
  await tx.done

  return { draftId, newlyReserved: true }
}

export async function completeDerivedPreparation(key: string, draftId: string) {
  const db = await database()
  const tx = db.transaction('drafts', 'readwrite')
  const storageKey = `derived:${key}`

  if ((await tx.store.get(storageKey)) === draftId)
    await tx.store.delete(storageKey)

  await tx.done
}
