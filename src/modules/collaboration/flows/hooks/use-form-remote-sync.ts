import type {
  FieldPath,
  FieldPathValue,
  FieldValues,
  UseFormReturn,
} from 'react-hook-form'
import type { RemoteFieldArrayAdapters } from '@/modules/resume/application/document/form-remote-sync'
import { classifyLeaf } from '@/modules/resume/application/document/classify-leaf'
import { useEffect, useEffectEvent, useRef } from 'react'
import {
  applyRemoteFormSyncPlan,
  planRemoteFormSync,
} from '@/modules/resume/application/document/form-remote-sync'

export function useFormRemoteSync<T extends FieldValues>(
  form: UseFormReturn<T>,
  storeData: T,
  fieldArrays: RemoteFieldArrayAdapters,
  sectionKey: string,
  atomicPaths: readonly string[] = [],
) {
  const isResettingRef = useRef(false)

  const apply = useEffectEvent(() => {
    const plan = planRemoteFormSync(
      form.getValues(),
      storeData,
      Object.keys(fieldArrays),
      atomicPaths,
      sectionKey,
    )

    if (!plan.fieldUpdates.length && !plan.fieldArrayOperations.length) return

    const active = document.activeElement

    const editing =
      active instanceof HTMLInputElement ||
      active instanceof HTMLTextAreaElement
        ? active
        : null

    let deferred = false

    isResettingRef.current = true

    applyRemoteFormSyncPlan(
      plan,
      {
        setValue(path, value, options) {
          // 避免在用户输入时挪动光标。失焦时重新读取当前数据，不能覆盖此后的本地编辑。
          if (
            path === editing?.name &&
            typeof value === 'string' &&
            classifyLeaf(sectionKey, path) === 'freeText'
          ) {
            deferred = true

            return
          }

          form.setValue(
            path as FieldPath<T>,
            value as FieldPathValue<T, FieldPath<T>>,
            options,
          )
        },
      },
      fieldArrays,
    )

    isResettingRef.current = false

    return deferred ? editing : null
  })

  useEffect(() => {
    const focused = apply()

    if (!focused) return

    const onBlur = () => apply()

    focused.addEventListener('blur', onBlur)

    return () => focused.removeEventListener('blur', onBlur)
  }, [form, storeData, sectionKey])

  return isResettingRef
}
