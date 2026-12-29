import { accountIdentity } from '@/modules/identity/adapters/account'
import type {
  GenerateVariantArgs,
  GenerationProgress,
} from '@/modules/optimization/contracts/variant'
import type { VariantTask } from '../types'
import { makeIdleTask } from '../types'
import type { TaskState } from './task-state'

function progressPatch(progress: GenerationProgress): Partial<VariantTask> {
  switch (progress.stage) {
    case 'keywords':
      return { keywords: progress.keywords }
    case 'draft':
      return {
        phase: 'rewriting',
        draftResumeId: progress.draft.draftId,
        draftRevision: progress.draft,
        retryDraft: undefined,
      }
    case 'conflict':
      return { draftResumeId: null, draftRevision: undefined, retryDraft: null }
    case 'parse':
    case 'rewrite': {
      const next: Partial<VariantTask> = {}

      if (progress.content !== undefined) next.rewriteContent = progress.content
      if (progress.reasoning !== undefined) {
        if (progress.stage === 'parse') next.parseReasoning = progress.reasoning
        else next.rewriteReasoning = progress.reasoning
      }
      if (progress.stage === 'rewrite' && progress.changes) {
        next.changes = progress.changes
        next.completedSections = Array.from(
          new Set(progress.changes.map((c) => c.section)),
        )
      }

      return next
    }
  }
}

export function createStartGenerate(state: TaskState) {
  const { controllers, patch, ports, refreshDraft } = state

  return async (input: GenerateVariantArgs, job?: VariantTask['job']) => {
    const { parentResumeId, retryDraft } = input

    // 同一原稿只接续已开始的任务，不因再次打开弹窗中止或重复计费。
    if (controllers.has(parentResumeId)) return

    // 丢失回执时继续同一次请求。用户重新选中失败稿才开始另一次重试。
    const args =
      retryDraft && !retryDraft.attemptId
        ? {
            ...input,
            retryDraft: { ...retryDraft, attemptId: crypto.randomUUID() },
          }
        : input

    const ctrl = new AbortController()
    const { userId: ownerId, accountRevision } = accountIdentity.getState()

    const assertCurrent = () => {
      if (
        ctrl.signal.aborted ||
        accountIdentity.getState().accountRevision !== accountRevision
      )
        throw new Error('登录状态已改变，请重新发起岗位定制')
    }

    controllers.set(parentResumeId, ctrl)

    patch(parentResumeId, {
      ...makeIdleTask(parentResumeId),
      submittedJd: args.jdText,
      retryDraft: args.retryDraft,
      forkedFrom: args.forkedFrom,
      job,
      phase: 'parsing',
    })

    try {
      const { draft, metadata } = await ports.generate(args, {
        ownerId,
        signal: ctrl.signal,
        assertCurrent,
        report(progress) {
          if (controllers.get(parentResumeId) === ctrl && !ctrl.signal.aborted)
            patch(parentResumeId, progressPatch(progress))
          if (progress.stage === 'draft')
            refreshDraft(accountRevision, progress.draft)
        },
      })

      refreshDraft(accountRevision, draft)
      assertCurrent()

      patch(parentResumeId, {
        phase: 'success',
        draftResumeId: draft.draftId,
        draftRevision: draft,
        keywords: metadata.keywords,
        changes: metadata.changes,
        matchRate: metadata.matchRate,
      })
    } catch (err) {
      if (ctrl.signal.aborted) return

      const message = err instanceof Error ? err.message : '派生失败'

      state.recordDraftFailure(parentResumeId, message)
      patch(parentResumeId, { phase: 'error', errorMessage: message })
    } finally {
      if (controllers.get(parentResumeId) === ctrl) {
        controllers.delete(parentResumeId)
      }
    }
  }
}
