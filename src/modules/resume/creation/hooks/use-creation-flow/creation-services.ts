import { creationDestination } from '@/modules/resume/creation/contracts/creation'
import { offlineResumeId } from '@/modules/resume/contracts/identity'
import {
  bindJobResume,
  readJobContext,
} from '@/modules/tracker/flows/job-context'
import { jobContextUrl } from '@/routes/tracker/job-context-url'
import { useJobContextStore } from '@/modules/tracker/store/job-context'
import { updatePreparation } from '@/modules/optimization/adapters/preparation/storage'
import { getDefaultTemplateSelection } from '@/modules/template/application/default-selection'
import { resumeTemplateSource } from '@/modules/template/adapters/source'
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

  const progress =
    draft.creation?.progress ??
    (draft.creation?.submitted ? { phase: 'submitted' as const } : undefined)

  const cleanupOnly = progress?.phase === 'cleanup'
  // 旧操作没有岗位记录，只能从未关联岗位的入口核实，不能补用当前路由。
  const targetJobId = draft.creation ? (draft.creation.jobId ?? null) : jobId

  if (!cleanupOnly && targetJobId !== jobId)
    return {
      status: 'different-job',
      jobId: targetJobId,
      message: targetJobId
        ? '这份简历是为另一个岗位创建的，请回到原岗位确认。'
        : '这份草稿没有岗位记录，请从简历库确认创建结果。',
    } as const

  const job = useJobContextStore.getState().context

  if (
    !cleanupOnly &&
    targetJobId &&
    (job?.id !== targetJobId || job.userId !== ownerId)
  )
    throw new Error('无法确认当前岗位，请重新打开岗位后重试')

  function currentTarget() {
    if (!isCurrent()) return false
    if (!targetJobId || cleanupOnly) return true

    const context = useJobContextStore.getState().context

    return context?.id === targetJobId && context.userId === ownerId
  }

  const selection =
    draft.creation?.selection ??
    draft.selectedTemplate ??
    (progress
      ? {
          ...(await getDefaultTemplateSelection()),
          name: '默认模板',
        }
      : null)

  if (!currentTarget()) return { status: 'cancelled' } as const
  if (!selection) throw new Error('请选择一个模板')

  const exampleSource =
    draft.contentSource === 'profile' || draft.contentSource === 'template'

  const original =
    draft.contentSource === 'template' && !draft.creation
      ? (await resumeTemplateSource.getExample(selection.example)).content
      : draft.content

  if (!currentTarget()) return { status: 'cancelled' } as const
  if (!original && !progress) throw new Error('请先准备简历内容')

  const importing =
    !draft.creation && !exampleSource && draft.contentSource !== 'blank'

  if (importing && !importReady(draft))
    throw new Error('尚未识别到可填充的内容，请补充内容或重新导入')

  const content =
    importing && original
      ? { ...original, visibility: importedVisibility(original) }
      : original

  const creation = draft.creation ?? {
    operationId: crypto.randomUUID(),
    jobId: targetJobId,
    expectedResumeId: targetJobId ? job?.resumeId : undefined,
    mode: creationDestination({
      preferred: draft.creationMode,
      cloudAvailable: online,
    }),
    selection,
    displayName: draft.displayName.trim() || creationName(draft),
    description: draft.description.trim(),
  }

  if (useCreationDraftStore.getState().draft !== draft)
    return { status: 'cancelled' } as const

  return submitResume({
    operation: {
      template: selection.template,
      example: selection.example,
      mode: creation.mode,
      operationId: creation.operationId,
      displayName: creation.displayName,
      description: creation.description ?? '',
      content: content ?? undefined,
    },
    exampleSource,
    progress,
    checkpoint: (next) =>
      persist({ creation: { ...creation, submitted: true, progress: next } }),
    isCurrent: currentTarget,
    reserve: async () => {
      await persist({ content, creation, selectedTemplate: selection })

      if (!currentTarget()) return

      const resumeId =
        creation.mode === 'local'
          ? offlineResumeId(creation.operationId)
          : creation.operationId

      await updatePreparation(resumeId, ownerId, (record) => ({
        ...record,
        profile: draft.profile,
        sourceText: draft.sourceText,
        sourceName: draft.sourceName,
        unassignedText: draft.unassignedText,
      }))

      if (currentTarget())
        await persist({
          creation: {
            ...creation,
            submitted: true,
            progress: { phase: 'submitted' },
          },
        })
    },
    unlock: () => persist({ creation: undefined }),
    discard,
    bind: targetJobId
      ? async (result, recovering) => {
          if (recovering) {
            const saved = await readJobContext(targetJobId, undefined, false)

            if (!currentTarget()) return
            if (saved.resumeId === result.resumeId) {
              useJobContextStore.getState().setContext(saved)

              return
            }
            if (saved.resumeId !== creation.expectedResumeId)
              throw new Error('岗位关联已改变，请回原岗位核对。')
          }

          if (creation.expectedResumeId === undefined)
            throw new Error('无法核实岗位原先的简历，请回原岗位核对。')

          const context = await bindJobResume(
            targetJobId,
            result.resumeId,
            currentTarget,
            creation.expectedResumeId,
          )

          if (currentTarget()) useJobContextStore.getState().setContext(context)
        }
      : undefined,
  })
}

export const creationServices = { submitDraft, jobContextUrl }
