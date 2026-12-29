import { currentRichTextSession } from '@/modules/resume/application/document/rich-text-session'
import type { FieldValues, UseFormReturn } from 'react-hook-form'
import type { RemoteFieldArrayAdapters } from '@/modules/resume/application/document/form-remote-sync'
import type { CaretPreservationConfig } from '../use-form-remote-sync'
import type { FormDataMap } from '@/modules/resume/contracts/fields'
import { useEffect } from 'react'
import useResumeStore from '@/modules/resume/store/form'
import { planRemoteFormSync } from '@/modules/resume/application/document/form-remote-sync'
import { useFormRemoteSync } from '../use-form-remote-sync'
import {
  classifyLeaf,
  RICH_TEXT_FIELDS,
} from '@/modules/resume/application/document/classify-leaf'
import { getActiveTextField } from './focus-registry'
import { buildWriteOps } from '@/modules/resume/application/document/write-plan'

// RHF 的 effect 可能还没收到最新镜像。先按条目身份恢复富文本，再计算 diff 和乐观状态。
export function preserveRichText(
  section: string,
  base: FieldValues,
  next: FieldValues,
): FieldValues {
  const field = RICH_TEXT_FIELDS[section as keyof typeof RICH_TEXT_FIELDS]

  if (!field || !base) return next
  if (!Array.isArray(base.items) || !Array.isArray(next.items))
    return { ...next, [field]: base[field] }

  const prior = base.items as FieldValues[]
  const byId = new Map(prior.map((item) => [item.entryId, item]))

  const items = (next.items as FieldValues[]).map((row, index) => {
    const current = row.entryId ? byId.get(row.entryId) : prior[index]

    return current ? { ...row, [field]: current[field] } : row
  })

  return { ...next, items }
}

const PHOTO_ATOMIC_PATHS = ['photo'] as const
const NO_ATOMIC_PATHS: readonly string[] = []

/**
 * 简历表单与协作 store 的双向字段级同步。
 *
 * 读路径：复用 `useFormRemoteSync` 增量同步远端变更到 RHF，并对同字段并发保持光标。
 * 写路径：本地表单变化时，以「变更前的 store 值」为 base 计算最小 diff，
 * 翻译成字段级写操作后交给 `updateFormFields`，只写实际变化的叶子，
 * 从而避免整段 section 覆盖导致的跨字段抢占与输入吞没。
 *
 * @param form RHF 实例
 * @param sectionKey 该表单对应的 store section（`basics` / `work_experience` 等）
 * @param storeData 该 section 的最新远端数据（来自 store）
 * @param fieldArrays 字段数组适配器（不抢焦点的 append/remove）
 */
export function useResumeFormSync<T extends FieldValues>(
  form: UseFormReturn<T>,
  sectionKey: keyof FormDataMap,
  storeData: T,
  fieldArrays: RemoteFieldArrayAdapters = {},
) {
  const caret: CaretPreservationConfig = {
    sectionKey: sectionKey as string,
    classify: classifyLeaf,
    getActiveField: getActiveTextField,
  }

  // 图像字节与尺寸必须同一次替换，防止协作合并出不匹配的照片描述。
  const atomicPaths =
    sectionKey === 'basics' ? PHOTO_ATOMIC_PATHS : NO_ATOMIC_PATHS

  const isResettingRef = useFormRemoteSync(
    form,
    storeData,
    fieldArrays,
    caret,
    atomicPaths,
  )

  useEffect(() => {
    return form.subscribe({
      formState: { values: true },
      callback: ({ values }) => {
        if (isResettingRef.current) {
          return
        }

        // 以「变更前的 store 值」为 base 计算最小 diff（实时读取，避免陈旧闭包）。
        const store = useResumeStore.getState()
        const base = store[sectionKey]
        const collaborative = !!currentRichTextSession(store.currentResumeId)

        const next = collaborative
          ? preserveRichText(sectionKey, base, values)
          : values

        const plan = planRemoteFormSync(
          base,
          next,
          Object.keys(fieldArrays),
          atomicPaths,
          sectionKey,
        )

        if (
          plan.fieldUpdates.length === 0 &&
          plan.fieldArrayOperations.length === 0
        ) {
          return
        }

        const ops = buildWriteOps(plan, sectionKey as string, classifyLeaf)

        useResumeStore.getState().updateFormFields(
          sectionKey,
          next as FormDataMap[typeof sectionKey],
          ops,
          // 增删条目仍需给 Yjs 植入或移除对应片段。
          {
            skipRichTextSync:
              collaborative && plan.fieldArrayOperations.length === 0,
          },
        )
      },
    })
    // fieldArrays 每次渲染重建，用其 key 集合作为稳定依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, sectionKey, isResettingRef, Object.keys(fieldArrays).join(',')])

  return isResettingRef
}
