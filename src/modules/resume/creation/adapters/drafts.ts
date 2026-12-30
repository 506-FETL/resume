import { preparationDatabase } from '@/lib/data/preparation-database'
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

export async function loadImportDraft(
  scope: string,
): Promise<ImportDraft | null> {
  const db = await preparationDatabase()
  const stored = await db.get('drafts', scope)

  if (!stored) return null

  // 旧版把已填写的名称、模板和操作号放在 creation 下。
  const { creation, ...draft } = stored

  return {
    ...draft,
    displayName: draft.displayName ?? creation?.displayName ?? '',
    description: draft.description ?? creation?.description ?? '',
    selectedTemplate: draft.selectedTemplate ?? creation?.selection,
    creationMode: draft.creationMode ?? creation?.mode,
    operationId: draft.operationId ?? creation?.operationId,
  }
}

export async function saveImportDraft(
  scope: string,
  draft: ImportDraft | null,
) {
  const db = await preparationDatabase()

  if (draft) await db.put('drafts', draft, scope)
  else await db.delete('drafts', scope)

  revision++
  listeners.forEach((listener) => listener())
}
