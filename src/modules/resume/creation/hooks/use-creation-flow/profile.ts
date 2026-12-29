import { createBlankResume } from '@/modules/import/domain/parse'
import { createProfileExample } from '@/modules/resume/creation/profile-example'
import { DEFAULT_ORDER } from '@/modules/resume/contracts/fields'
import { DEFAULT_VISIBILITY } from '@/modules/resume/contracts/schema/visibility'
import { useCreationDraftStore } from '@/modules/resume/creation/draft-store'
import type { CreationEntry } from '@/modules/resume/creation/types'
import { resumeDraftStep } from '@/modules/resume/creation/utils'

export function openCreationEntry(entry: CreationEntry) {
  const { draft, ready, setStep } = useCreationDraftStore.getState()

  if (!ready) return

  const previous = resumeDraftStep(draft)

  if (entry === 'resume') return setStep(previous)
  if (
    draft.creation ||
    (previous !== 'choose' && !(entry === 'import' && previous === 'import'))
  )
    return setStep('choose')
  if (entry === 'blank') return prepareProfileDraft('blank')

  setStep(entry)
}

export function prepareProfileDraft(source: 'profile' | 'blank' = 'profile') {
  const { draft, ready, patch, setStep } = useCreationDraftStore.getState()

  if (!ready || draft.creation) return

  const content =
    source === 'blank'
      ? createBlankResume()
      : createProfileExample(draft.profile)

  patch({
    ...(draft.contentSource !== source && {
      displayName: '',
      description: '',
      selectedTemplate: undefined,
    }),
    content:
      source === 'blank'
        ? {
            ...content,
            order: [...DEFAULT_ORDER],
            visibility: { ...DEFAULT_VISIBILITY },
          }
        : content,
    contentSource: source,
    creationMode: undefined,
    sourceText: '',
    sourceName: '',
    unassignedText: '',
    warnings: [],
  })

  setStep('template')
}
