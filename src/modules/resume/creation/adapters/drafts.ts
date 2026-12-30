import { preparationDatabase } from '@/lib/data/preparation-database'
import type { PreparationRecord } from '@/modules/optimization/domain/preparation/types'
import type { TemplateCreationDraft } from '../contracts/creation'
import type { ImportDraft } from '../contracts/drafts'

const listeners = new Set<() => void>()
let revision = 0

export function subscribeDraft(listener: () => void) {
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}

export const getDraftRevision = () => revision

export class DraftChanged extends Error {
  constructor() {
    super('这份草稿已在其他窗口修改，请重新打开确认。')
  }
}

export interface DraftPreparation {
  key: string
  record: PreparationRecord | null
}

// 保留旧数据库、存储键和草稿结构。旧草稿没有写入标识，首次保存时才补入。
// 每次读取绑定自己的写入游标。旧窗口或上一次打开的回调不能清空后来的草稿。
async function openDraft<T extends object>(key: string) {
  const db = await preparationDatabase()

  const stored = (await db.get('drafts', key)) as
    | (T & { draftRevision?: string })
    | undefined

  let expected = stored ? (stored.draftRevision ?? 'legacy') : null

  return {
    draft: (stored ?? null) as T | null,
    async save(next: T | null, preparation?: DraftPreparation) {
      const revisionId = next ? crypto.randomUUID() : null
      const stores = preparation ? ['drafts', 'records'] : ['drafts']
      const tx = db.transaction(stores, 'readwrite')
      const drafts = tx.objectStore('drafts')
      const current = await drafts.get(key)

      const revisionBefore = current
        ? (current.draftRevision ?? 'legacy')
        : null

      if (expected !== revisionBefore) {
        await tx.done

        throw new DraftChanged()
      }

      // 原文与首次提交的操作号一起落盘，明确未写入时一起撤回。
      const writes = [
        tx.done,
        next
          ? drafts.put({ ...next, draftRevision: revisionId }, key)
          : drafts.delete(key),
      ]

      if (preparation) {
        const records = tx.objectStore('records')
        const { key, record } = preparation

        writes.push(record ? records.add(record, key) : records.delete(key))
      }

      await Promise.all(writes)
      expected = revisionId
      revision++
      listeners.forEach((listener) => listener())
    },
  }
}

export const openImportDraft = (scope: string) => openDraft<ImportDraft>(scope)

export async function loadImportDraft(scope: string) {
  return (await openImportDraft(scope)).draft
}

export const openTemplateCreationDraft = (key: string) =>
  openDraft<TemplateCreationDraft>(`template-creation:${key}`)
