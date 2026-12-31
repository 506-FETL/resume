import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import type { PreparationRecord } from '../../domain/preparation/types'
import {
  preparationDatabase as database,
  preparationScope,
} from '@/lib/data/preparation-database'

import { workspaceQueryClient } from '@/lib/data/query-client'

export const preparationKey = (id: string | null, owner: string | null) =>
  ['preparation', owner, id] as const

export function recordKey(resumeId: string, ownerId: string | null) {
  if (!isOfflineResumeId(resumeId) && !ownerId)
    throw new Error('请登录后读取这份简历的检查记录')

  return `${preparationScope(ownerId)}:${resumeId}`
}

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
  return (
    (await findPreparation(resumeId, ownerId)) ?? {
      evidence: [],
      resolutions: {},
    }
  )
}

export async function updatePreparation(
  resumeId: string,
  ownerId: string | null,
  update: (record: PreparationRecord) => PreparationRecord,
) {
  const key = recordKey(resumeId, ownerId)
  const db = await database()
  const tx = db.transaction('records', 'readwrite')

  const [, next] = await Promise.all([tx.done, write()])

  workspaceQueryClient.setQueryData(preparationKey(resumeId, ownerId), next)

  async function write() {
    const record: PreparationRecord = (await tx.store.get(key)) ?? {
      evidence: [],
      resolutions: {},
    }

    const next = update(record)

    await tx.store.put(next, key)

    return next
  }
}
