import type { PersistedResumeSnapshot } from '@/lib/schema/resume/persisted'
import { resolveTemplateReference } from '@/lib/resume-template/binding'
import { templateKey } from '@/lib/resume-template/source/types'
import { useResumeTemplateStore } from '@/store/resume-template'
import { mapSourceToPersistedSnapshot } from '@/store/resume/helpers/transform'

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
