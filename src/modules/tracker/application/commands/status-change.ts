import { WorkflowRevisionConflict } from '../../contracts/errors'
import { trackerBusinessDate } from '../../contracts/follow-up'
import type { ApplicationStatus, BoardPlacement } from '../../contracts/jobs'
import {
  assertWorkflowRevision,
  storedWorkflowRevision,
  type EditableJobFields,
} from '../../contracts/commands'
import { appendStatusChangeActivity } from '../../domain/process/activities'
import {
  decideJobTransition,
  normalizeJobWorkflow,
  transitionJobWorkflow,
} from '../../domain/process/workflow'
import type { PersistenceRuntime } from '../workflow/runtime'
import type { WorkflowDrafts } from './workflow-drafts'
import type { FieldWrites } from './field-writes'
import type { RecordBoardSubmission } from './submission-actions'

export function createStatusChange(
  core: PersistenceRuntime,
  drafts: WorkflowDrafts,
  writes: FieldWrites,
  recordBoardSubmission: RecordBoardSubmission,
) {
  const { find, isLive, merge, enqueue, requestFlush } = core
  const { persistDirty } = drafts
  const { writePatch } = writes

  return (
    id: string,
    target: ApplicationStatus,
    fields: EditableJobFields = {},
    expected?: number | BoardPlacement,
  ) => {
    const placement = typeof expected === 'object' ? expected : undefined
    const neighbors = placement ? writes.pendingNeighbors(id, placement) : []
    const previous = placement && core.get().boardMoves.get(id)
    const pendingDraft = placement && core.runtimes.get(id)?.flushTask

    const origin =
      placement?.expectedWorkflowRevision ?? find(id)?.workflow_revision

    const task = enqueue(id, async (runtime) => {
      if (
        'status' in fields ||
        'stage_details' in fields ||
        'interview_sub_stages' in fields ||
        'activities' in fields
      )
        throw new Error('附加字段不能覆盖流程状态、内容或活动')

      if (placement?.source === target) {
        await writePatch(id, runtime, {}, undefined, placement, neighbors)

        return
      }

      let revision = typeof expected === 'number' ? expected : undefined

      if (placement) {
        // 连续移动同一张卡时，后一次使用前一次的保存回执。
        if (previous) await previous.task

        const receipt = pendingDraft && (await pendingDraft)
        const job = find(id)

        if (!job || !isLive(id, runtime))
          throw new Error('该职位已删除或不可用')
        if (job.status !== placement.source)
          throw new WorkflowRevisionConflict()

        revision = storedWorkflowRevision(
          previous ? job.workflow_revision : (receipt ?? origin),
        )

        if (job.workflow_revision !== revision)
          throw new WorkflowRevisionConflict()

        // 首次投递由投递事务推进并返回最新流程，不预读整份流程。
        const firstApplication =
          job.status === 'saved' && target === 'applied' && !job.has_submission

        if (!firstApplication) {
          await core.get().ensureJobLoaded(id)

          if (!isLive(id, runtime)) throw new Error('该职位已删除或不可用')

          assertWorkflowRevision(find(id)!, revision)
        }
      }

      // 在同一串行任务内刷新，不能等待自己后面的队列。
      requestFlush(runtime)

      const receipt = await persistDirty(id, runtime)

      runtime.flushVersions = {}

      if (!isLive(id, runtime)) throw new Error('该职位已删除或不可用')

      let job = find(id)!

      if (placement) {
        if (runtime.dirty.size) throw new WorkflowRevisionConflict()

        revision = receipt ?? revision

        if (
          job.workflow_revision !== revision ||
          placement.source !== job.status
        )
          throw new WorkflowRevisionConflict()

        if (decideJobTransition(job, target).kind === 'record-submission') {
          await recordBoardSubmission(
            id,
            runtime,
            placement,
            neighbors,
            storedWorkflowRevision(revision),
          )

          // 后续阶段补记投递不会改变阶段，仍需按读回的版本回退到原落点。
          if (placement.source === 'saved') return
          if (!isLive(id, runtime)) throw new Error('该职位已删除或不可用')

          job = find(id)!
        }
      } else if (revision !== undefined) assertWorkflowRevision(job, revision)

      if (job.status === target) {
        if (Object.keys(fields).length) await writePatch(id, runtime, fields)

        return
      }

      if (decideJobTransition(job, target).kind !== 'change')
        throw new Error('职位状态已变化，请重新选择下一步')

      const at = new Date(core.ports.now())

      const transitioned = transitionJobWorkflow(
        job,
        target,
        placement && target === 'applied' ? '' : trackerBusinessDate(at),
        core.ports.createId,
      )

      await writePatch(
        id,
        runtime,
        {
          ...fields,
          status: transitioned.status,
          stage_details: transitioned.stage_details,
          interview_sub_stages: transitioned.interview_sub_stages,
          activities: appendStatusChangeActivity(job, target, {
            id: core.ports.createId(),
            at: at.toISOString(),
          }),
        },
        undefined,
        placement,
        neighbors,
      )

      // 请求期间可能继续编辑内容，以成功状态规范化最新草稿。
      if (isLive(id, runtime)) {
        const latest = normalizeJobWorkflow(find(id)!)

        merge(id, {
          stage_details: latest.stage_details,
          interview_sub_stages: latest.interview_sub_stages,
        })

        await persistDirty(id, runtime)
      }
    })

    if (!placement) return task

    core.set((state) => ({
      boardMoves: new Map(state.boardMoves).set(id, {
        status: target,
        placement,
        task,
      }),
    }))

    return task.finally(() => {
      const { boardMoves } = core.get()

      if (boardMoves.get(id)?.task !== task) return

      const next = new Map(boardMoves)

      next.delete(id)
      core.set({ boardMoves: next })
    })
  }
}
