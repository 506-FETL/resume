import { backgroundFailure } from '@/lib/diagnostics'
import type {
  CreateTemplateResumeInput,
  PreviewedCreationResources,
} from '@/modules/resume/creation/contracts/creation'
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
import { persistPreparedResume } from './template/browser-persistence'

export async function submitResume({
  operation,
  preview,
  exampleSource,
  isCurrent,
}: {
  operation: CreateTemplateResumeInput
  preview?: PreviewedCreationResources
  exampleSource: boolean
  isCurrent: () => boolean
}) {
  const ownerId = useUserStore.getState().currentUser?.id ?? null

  const prepared = await prepareTemplateResume(
    operation,
    resumeTemplateSource,
    {
      operationId: operation.operationId ?? crypto.randomUUID(),
      ownerId,
    },
    preview,
  )

  if (!isCurrent()) return null

  const result = await persistPreparedResume(prepared)

  if (!isCurrent()) return null

  if (exampleSource) {
    recordPreparationEvidence(
      result.resumeId,
      ownerId,
      DEFAULT_ORDER.flatMap((section) =>
        collectSectionEvidence(section, prepared.snapshot[section], 'example'),
      ),
      '简历已创建，示例检查记录保存失败，导出前请核对示例内容',
    ).catch(backgroundFailure.save)
  }

  useResumeListStore.getState().invalidateLibrary('on-next-visit')

  useCurrentResumeStore
    .getState()
    .setCurrentResume(result.resumeId, result.type)

  return result
}
