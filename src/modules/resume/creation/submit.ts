import { backgroundFailure } from '@/lib/diagnostics'
import type {
  CreatedTemplateResume,
  CreationProgress,
  CreateTemplateResumeInput,
  PreviewedCreationResources,
} from '@/modules/resume/creation/contracts/creation'
import { submitCreation } from '@/modules/resume/creation/application/submit'
import { DEFAULT_ORDER } from '@/modules/resume/contracts/fields'
import {
  collectSectionEvidence,
  recordPreparationEvidence,
} from '@/modules/optimization/adapters/evidence-service'
import useResumeListStore from '@/modules/resume/library/store'
import useCurrentResumeStore from '@/modules/resume/store/current'
import useUserStore from '@/modules/identity/store'
import { resumeTemplateSource } from '@/modules/template/adapters/source'
import { prepareTemplateResume } from './template/prepare'
import { readCreationResult } from './template/browser-persistence'
import { useResumeCreationStore } from './store'

export async function submitResume({
  operation,
  preview,
  exampleSource,
  progress,
  checkpoint,
  isCurrent,
  reserve,
  unlock,
  discard,
  bind,
}: {
  operation: CreateTemplateResumeInput
  preview?: PreviewedCreationResources
  exampleSource: boolean
  progress?: CreationProgress
  checkpoint: (progress: CreationProgress) => Promise<void>
  isCurrent: () => boolean
  reserve: () => Promise<void>
  unlock: () => Promise<void>
  discard: () => Promise<void>
  bind?: (result: CreatedTemplateResume, recovering: boolean) => Promise<void>
}) {
  const store = useResumeCreationStore.getState()

  const outcome = await submitCreation({
    operation,
    ownerId: useUserStore.getState().currentUser?.id ?? null,
    progress,
    checkpoint,
    isCurrent,
    reserve,
    unlock,
    discard,
    bind,
    read: readCreationResult,
    write: () => store.submit(operation, preview, isCurrent),
    recordEvidence: exampleSource
      ? async (target, prepared) => {
          const original =
            prepared ??
            (await prepareTemplateResume(
              operation,
              resumeTemplateSource,
              target,
              preview,
            ))

          if (!isCurrent()) return

          // 恢复时先取回示例。登记待写入内容后，编辑器可在后台继续保存。
          recordPreparationEvidence(
            target.resumeId,
            target.ownerId,
            DEFAULT_ORDER.flatMap((section) =>
              collectSectionEvidence(
                section,
                original.snapshot[section],
                'example',
              ),
            ),
            '简历已创建，示例检查记录保存失败，请在导出前重试',
          ).catch(backgroundFailure.save)
        }
      : undefined,
  })

  if (outcome.status !== 'created') return outcome
  if (!isCurrent()) return { status: 'cancelled' } as const

  const { result } = outcome

  useResumeListStore.getState().addResume({
    resume_id: result.resumeId,
    display_name: result.displayName,
    description: result.description,
    type: result.type,
    created_at: result.createdAt,
    updated_at: result.updatedAt,
    isOffline: result.mode === 'local',
    templateBinding: result.templateBinding,
  })

  useCurrentResumeStore
    .getState()
    .setCurrentResume(result.resumeId, result.type)

  return outcome
}
