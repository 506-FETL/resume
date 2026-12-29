import type { organizeResumeText } from '@/modules/experience/flows/organize'
import { DEFAULT_ORDER } from '@/modules/resume/contracts/fields'
import { useCreationDraftStore } from '@/modules/resume/creation/draft-store'
import { importedVisibility } from '@/modules/resume/creation/utils'

export function storeImportResult(
  result: Awaited<ReturnType<typeof organizeResumeText>>,
  source: { text: string; sourceName: string },
  file?: File,
) {
  const state = useCreationDraftStore.getState()

  state.patch({
    ...result,
    ...(file || state.draft.contentSource !== 'import'
      ? {
          displayName: '',
          description: '',
        }
      : {}),
    sourceText: source.text,
    sourceName: source.sourceName,
    selectedTemplate: undefined,
    contentSource: 'import',
    creationMode: undefined,
    content: {
      ...result.content,
      order: [...DEFAULT_ORDER],
      visibility: importedVisibility(result.content),
    },
    profile:
      result.content.work_experience.items.length > 0
        ? 'experienced'
        : state.draft.profile,
  })
}
