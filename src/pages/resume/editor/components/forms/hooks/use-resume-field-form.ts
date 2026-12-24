import type { FieldArrayPath, FieldValues } from 'react-hook-form'
import type { ZodType } from 'zod'
import type { RemoteFieldArrayAdapters } from '@/modules/resume/application/document/form-remote-sync'
import type { FormDataMap } from '@/modules/resume/contracts/fields'
import { zodResolver } from '@hookform/resolvers/zod'
import { createElement, useMemo } from 'react'
import { useFieldArray, useForm } from 'react-hook-form'
import { ResumeFormSync } from '../shared/resume-form-sync'
import { createResumeEntryId } from '@/composition/resume/document/entry-id'

interface UseResumeFieldFormOptions<
  TFieldValues extends FieldValues,
  TArrayFieldName extends FieldArrayPath<TFieldValues>,
> {
  fieldName: keyof FormDataMap
  schema: ZodType
  storeFormData: TFieldValues
  arrayFieldName: TArrayFieldName
  defaultItem?: FieldValues[string]
}

export function useResumeFieldForm<
  TFieldValues extends FieldValues,
  TArrayFieldName extends FieldArrayPath<TFieldValues>,
>({
  fieldName,
  schema,
  storeFormData,
  arrayFieldName,
  defaultItem,
}: UseResumeFieldFormOptions<TFieldValues, TArrayFieldName>) {
  const form = useForm<TFieldValues>({
    resolver: zodResolver(schema as any) as any,
    defaultValues: storeFormData as any,
    mode: 'onChange',
    reValidateMode: 'onChange',
  })

  const { fields, append, remove, move } = useFieldArray({
    control: form.control,
    name: arrayFieldName,
  })

  const remoteFieldArrays = useMemo<RemoteFieldArrayAdapters>(
    () => ({
      [arrayFieldName]: {
        append: (value, options) => append(value as any, options),
        remove,
        move,
      },
    }),
    [append, arrayFieldName, remove, move],
  )

  const sync = useMemo(
    () =>
      createElement(ResumeFormSync<TFieldValues>, {
        form,
        section: fieldName,
        fieldArrays: remoteFieldArrays,
      }),
    [form, fieldName, remoteFieldArrays],
  )

  function onAddItem() {
    if (defaultItem) {
      const entryId = createResumeEntryId()

      append({ ...defaultItem, entryId } as any, { shouldFocus: false })

      return entryId
    }
  }

  return { form, fields, append, remove, move, onAddItem, sync }
}
