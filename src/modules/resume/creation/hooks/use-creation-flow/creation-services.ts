import { toast } from 'sonner'
import { creationDestination } from '@/modules/resume/creation/contracts/creation'
import { bindJobResume } from '@/modules/tracker/flows/job-context'
import { jobContextUrl } from '@/routes/tracker/job-context-url'
import { useJobContextStore } from '@/modules/tracker/store/job-context'
import { updatePreparation } from '@/modules/optimization/adapters/preparation/storage'
import { useCreationDraftStore } from '@/modules/resume/creation/draft-store'
import { submitResume } from '@/modules/resume/creation/submit'
import {
  creationName,
  importedVisibility,
  importReady,
} from '@/modules/resume/creation/utils'

async function submitDraft({
  online,
  ownerId,
  jobId,
  isCurrent,
}: {
  online: boolean
  ownerId: string | null
  jobId: string | null
  isCurrent: () => boolean
}) {
  const { ready, draft, persist, discard } = useCreationDraftStore.getState()

  if (!ready) throw new Error('草稿尚未读取成功')

  const job = useJobContextStore.getState().context

  if (jobId && (job?.id !== jobId || job.userId !== ownerId))
    throw new Error('无法确认当前岗位，请重新打开岗位后重试')

  const selection = draft.selectedTemplate

  if (!selection) throw new Error('请选择一个模板')

  const exampleSource =
    draft.contentSource === 'profile' || draft.contentSource === 'template'

  const importing = !exampleSource && draft.contentSource !== 'blank'

  if (importing && !importReady(draft))
    throw new Error('尚未识别到可填充的内容，请补充内容或重新导入')
  if (draft.contentSource !== 'template' && !draft.content)
    throw new Error('请先准备简历内容')

  const operationId = draft.operationId ?? crypto.randomUUID()

  const mode = creationDestination({
    preferred: draft.creationMode,
    cloudAvailable: online,
  })

  if (!draft.operationId || useCreationDraftStore.getState().saveError)
    await persist({ operationId, creationMode: mode })
  if (!isCurrent()) return null

  const result = await submitResume({
    operation: {
      template: selection.template,
      example: selection.example,
      mode,
      operationId,
      displayName: draft.displayName.trim() || creationName(draft),
      description: draft.description.trim(),
      content:
        draft.contentSource === 'template'
          ? undefined
          : importing && draft.content
            ? {
                ...draft.content,
                visibility: importedVisibility(draft.content),
              }
            : (draft.content ?? undefined),
    },
    exampleSource,
    isCurrent,
  })

  if (!result) return null

  try {
    if (importing)
      await updatePreparation(result.resumeId, ownerId, (record) => ({
        ...record,
        profile: draft.profile,
        sourceText: draft.sourceText,
        sourceName: draft.sourceName,
        unassignedText: draft.unassignedText,
      }))
    if (isCurrent()) await discard()
  } catch {
    toast.warning('简历已创建，导入草稿未清除，请保留原文。')
  }

  let bound = false

  if (jobId && job && mode === 'cloud' && isCurrent()) {
    try {
      const context = await bindJobResume(
        jobId,
        result.resumeId,
        isCurrent,
        job.resumeId,
      )

      if (isCurrent()) useJobContextStore.getState().setContext(context)

      bound = true
    } catch {
      toast.warning('简历已创建，岗位关联未确认，请回到岗位查看。')
    }
  }

  return { result, bound }
}

export const creationServices = { submitDraft, jobContextUrl }
