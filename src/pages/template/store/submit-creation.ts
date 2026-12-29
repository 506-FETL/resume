import type { CreateTemplateResumeInput } from '@/modules/resume/creation/contracts/creation'
import { templateOperation } from '@/modules/resume/creation/application/submit'
import {
  exampleKey,
  templateKey,
} from '@/modules/template/contracts/catalog-keys'
import { submitResume } from '@/modules/resume/creation/submit'
import { useResumeTemplateStore } from '@/modules/template/store'
import { useTemplateCreationDraftStore } from './creation'

export function saveTemplateResume(
  selection: Pick<CreateTemplateResumeInput, 'template' | 'example' | 'mode'>,
  isCurrent: () => boolean,
) {
  const { draft, setOperation, discard } =
    useTemplateCreationDraftStore.getState()

  const submission = templateOperation(draft, selection, () =>
    crypto.randomUUID(),
  )

  const { operation } = submission
  const resources = useResumeTemplateStore.getState()
  const definition = resources.definitions[templateKey(operation.template)]
  const example = resources.examples[exampleKey(operation.example)]

  return submitResume({
    ...submission,
    preview:
      definition?.status === 'ready' && example?.status === 'ready'
        ? { definition: definition.data, example: example.data }
        : undefined,
    isCurrent,
    reserve: () => setOperation(operation, { phase: 'submitted' }),
    checkpoint: (progress) => setOperation(operation, progress),
    unlock: () => setOperation(undefined),
    discard,
  })
}
