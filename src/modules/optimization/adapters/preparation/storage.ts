import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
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
