import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import { resolveTemplateReference } from '@/modules/template/domain/binding'
import { templateKey } from '@/modules/template/contracts/catalog-keys'
import { useResumeTemplateStore } from '@/modules/template/store'
import { mapSourceToPersistedSnapshot } from '@/modules/resume/domain/snapshot'

export async function prepareSnapshot(
  source: Record<string, unknown>,
  signal: AbortSignal,
): Promise<PersistedResumeSnapshot> {
  signal.throwIfAborted()

  const snapshot = mapSourceToPersistedSnapshot(source)
  const ref = resolveTemplateReference(snapshot.templateBinding)

  await useResumeTemplateStore.getState().loadDefinition(ref)

  signal.throwIfAborted()

  const resource =
    useResumeTemplateStore.getState().definitions[templateKey(ref)]

  if (resource?.status === 'error') throw resource.error

  return snapshot
}
