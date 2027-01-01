import { queryOptions } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { preparationDatabase } from '@/lib/data/preparation-database'
import type { ImportDraft } from '../contracts/drafts'

export function importDraftQuery(scope: string) {
  return queryOptions({
    queryKey: ['import-draft', scope],
    networkMode: 'always',
    queryFn: () => readDraft(scope),
  })
}

export const loadImportDraft = (scope: string) =>
  client.fetchQuery(importDraftQuery(scope))

async function readDraft(scope: string): Promise<ImportDraft | null> {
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

  client.setQueryData(importDraftQuery(scope).queryKey, draft)
}
