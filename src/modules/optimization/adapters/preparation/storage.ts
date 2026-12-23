import {
  isOfflineResumeId,
  offlineResumeId,
} from '@/modules/resume/contracts/identity'
import type {
  ContentEvidence,
  PreparationRecord,
} from '../../domain/preparation/types'
import {
  preparationDatabase as database,
  preparationScope,
} from '@/lib/data/preparation-database'

const listeners = new Set<() => void>()
let revision = 0

function recordKey(resumeId: string, ownerId: string | null) {
  if (!isOfflineResumeId(resumeId) && !ownerId)
    throw new Error('请登录后读取这份简历的检查记录')

  return `${preparationScope(ownerId)}:${resumeId}`
}

function notify() {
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

  const record: PreparationRecord = (await tx.store.get(key)) ?? {
    evidence: [],
    resolutions: {},
  }

  await tx.store.put(update(record), key)
  await tx.done
  notify()
}

interface TransferReservation {
  targetId: string
  copied?: boolean
}

/** 上传前只固定目标。云端内容一致后，才把游客和当前账号的检查记录交给该目标。 */
export async function prepareOfflineTransfer(
  resumeId: string,
  ownerId: string,
) {
  const db = await database()
  const tx = db.transaction('drafts', 'readwrite')
  const key = `migration:${preparationScope(ownerId)}:${resumeId}`

  const stored: string | TransferReservation | undefined =
    await tx.store.get(key)

  const previous = typeof stored === 'string' ? { targetId: stored } : stored
  const targetId = previous?.targetId ?? crypto.randomUUID()

  if (!previous || typeof stored === 'string')
    await tx.store.put({ targetId }, key)

  await tx.done

  return {
    targetId,
    async copyPreparation(inherited: ContentEvidence[]) {
      const copy = db.transaction(['drafts', 'records'], 'readwrite')
      const mappings = copy.objectStore('drafts')
      const mapping: TransferReservation | undefined = await mappings.get(key)

      if (mapping?.targetId !== targetId)
        throw new Error('同步目标已变化，请重新核对')
      if (mapping.copied) {
        await copy.done

        return
      }

      const records = copy.objectStore('records')
      const targetKey = recordKey(targetId, ownerId)

      const guest: PreparationRecord | undefined = await records.get(
        recordKey(resumeId, null),
      )

      const owned: PreparationRecord | undefined = await records.get(
        recordKey(resumeId, ownerId),
      )

      const existing: PreparationRecord | undefined =
        await records.get(targetKey)

      const merged: PreparationRecord = {
        ...guest,
        ...owned,
        ...existing,
        evidence: [
          ...new Map(
            [
              ...(guest?.evidence ?? []),
              ...inherited,
              ...(owned?.evidence ?? []),
              ...(existing?.evidence ?? []),
            ].map((item) => [item.id, item]),
          ).values(),
        ],
        resolutions: {
          ...guest?.resolutions,
          ...owned?.resolutions,
          ...existing?.resolutions,
        },
      }

      // 记录和完成标记同事务提交。若只剩本地清理，重试不能复活用户已撤销的确认。
      await records.put(merged, targetKey)
      await mappings.put({ targetId, copied: true }, key)
      await copy.done
      notify()
    },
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

  const targetId: string =
    (await tx.store.get(storageKey)) ??
    (offline ? offlineResumeId(crypto.randomUUID()) : crypto.randomUUID())

  await tx.store.put(targetId, storageKey)
  await tx.done

  return targetId
}

export async function completeDerivedPreparation(key: string, draftId: string) {
  const db = await database()
  const tx = db.transaction('drafts', 'readwrite')
  const storageKey = `derived:${key}`

  if ((await tx.store.get(storageKey)) === draftId)
    await tx.store.delete(storageKey)

  await tx.done
}
