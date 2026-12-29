import { backgroundFailure } from '@/lib/diagnostics'
import type { useTemplateCreation } from '../../hooks/use-template-creation'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { Ref } from 'react'
import { useTemplateCreationDraftStore } from '../../store/creation'

export default function TemplateCreationForm({
  formId,
  formRef,
  creation,
  onCreate,
}: {
  formId: string
  formRef: Ref<HTMLFormElement>
  creation: ReturnType<typeof useTemplateCreation>
  onCreate: () => void
}) {
  const { loading, locked, ready } = creation
  const draft = useTemplateCreationDraftStore((state) => state.draft)
  const patchDraft = useTemplateCreationDraftStore((state) => state.patch)
  const disabled = !ready || loading || locked

  return (
    <form
      id={formId}
      ref={formRef}
      onFocus={() =>
        import('../../store/submit-creation').catch(backgroundFailure.script)
      }
      onSubmit={(event) => {
        event.preventDefault()

        if (ready && !loading) onCreate()
      }}
    >
      <FieldGroup className='gap-5'>
        <Field>
          <FieldLabel htmlFor={`${formId}-name`}>简历名称</FieldLabel>
          <Input
            id={`${formId}-name`}
            name='displayName'
            value={ready ? draft.displayName : ''}
            placeholder='示例简历'
            maxLength={50}
            disabled={disabled}
            className='bg-background'
            onChange={(event) =>
              patchDraft({ displayName: event.target.value })
            }
          />
        </Field>
        <Field>
          <FieldLabel htmlFor={`${formId}-description`}>
            描述（选填）
          </FieldLabel>
          <Textarea
            id={`${formId}-description`}
            name='description'
            value={ready ? draft.description : ''}
            placeholder='例如：用于前端岗位投递'
            rows={4}
            maxLength={200}
            disabled={disabled}
            className='min-h-24 resize-y bg-background'
            onChange={(event) =>
              patchDraft({ description: event.target.value })
            }
          />
        </Field>
      </FieldGroup>
    </form>
  )
}
