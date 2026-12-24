import type {
  GenerateVariantArgs,
  GenerationProgress,
} from '@/modules/optimization/contracts/variant'
import type { VariantTask } from '../types'
import { makeIdleTask } from '../types'
import { recordDraftFailure } from './task-actions'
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
      }
    case 'conflict':
      return { draftResumeId: null, draftRevision: undefined }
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
  const { controllers, patch, ports, stop } = state

  return async (args: GenerateVariantArgs) => {
    const { parentResumeId } = args

    stop(parentResumeId)

    const ctrl = new AbortController()
    const ownerId = ports.owner()

    const assertCurrent = () => {
      if (ctrl.signal.aborted || ports.owner() !== ownerId)
        throw new Error('登录状态已改变，请重新发起岗位定制')
    }

    const unsubscribe = ports.subscribeOwner((id) => {
      if (id !== ownerId && !ctrl.signal.aborted) {
        ctrl.abort()

        patch(parentResumeId, {
          phase: 'aborted',
          errorMessage: '登录状态已改变，请重新发起岗位定制',
        })
      }
    })

    controllers.set(parentResumeId, ctrl)
    patch(parentResumeId, { ...makeIdleTask(parentResumeId), phase: 'parsing' })

    try {
      const { draft, metadata } = await ports.generate(args, {
        ownerId,
        signal: ctrl.signal,
        assertCurrent,
        report(progress) {
          if (controllers.get(parentResumeId) === ctrl && !ctrl.signal.aborted)
            patch(parentResumeId, progressPatch(progress))
        },
      })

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

      recordDraftFailure(state, parentResumeId, message)
      patch(parentResumeId, { phase: 'error', errorMessage: message })
    } finally {
      unsubscribe()

      if (controllers.get(parentResumeId) === ctrl) {
        controllers.delete(parentResumeId)
      }
    }
  }
}
