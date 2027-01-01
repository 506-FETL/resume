import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import { resolveTemplateReference } from '@/modules/template/domain/binding'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { definitionQuery } from '@/modules/template/store'
import { mapSourceToPersistedSnapshot } from '@/modules/resume/domain/snapshot'

export async function prepareSnapshot(
  source: Record<string, unknown>,
  signal: AbortSignal,
): Promise<PersistedResumeSnapshot> {
  signal.throwIfAborted()

  const snapshot = mapSourceToPersistedSnapshot(source)
  const ref = resolveTemplateReference(snapshot.templateBinding)

  await workspaceQueryClient.fetchQuery(definitionQuery(ref))

  return snapshot
}
