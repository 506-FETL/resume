import { trackerBusinessDate } from '../../contracts/follow-up'
import type { PersistenceRuntime } from '../workflow/runtime'
import type { WorkflowDrafts } from './workflow-drafts'
import type { FieldWrites } from './field-writes'
import type {
  ApplicationStatus,
  InterviewSubStage,
  StageDetail,
} from '@/modules/tracker/contracts/jobs'
import {
  assertWorkflowRevision,
  type EditableJobFields,
  type TimelineNoteCommand,
} from '../../contracts/commands'
import {
  appendStatusChangeActivity,
  changeTimelineNotes,
} from '@/modules/tracker/domain/process/activities'
import {
  decideJobTransition,
  normalizeInterviewSubStages,
  normalizeJobWorkflow,
  transitionJobWorkflow,
} from '@/modules/tracker/domain/process/workflow'

export function createWorkflowActions(
  core: PersistenceRuntime,
  drafts: WorkflowDrafts,
  writes: FieldWrites,
) {
  const { find, runtimeFor, runtimes, enqueue } = core

  const { persistDirty, editWorkflow, flushWorkflow } = drafts
  const { writePatch } = writes

  return {
    changeNotes: (id: string, command: TimelineNoteCommand) =>
      enqueue(id, (runtime) => {
        const current = find(id)!

        const activities = changeTimelineNotes(
          current.activities,
          command,
          () => ({
            id: core.ports.createId(),
            at: new Date(core.ports.now()).toISOString(),
          }),
        )

        return writePatch(id, runtime, { activities })
      }),
    saveJobFields: (
      id: string,
      changes: EditableJobFields,
      expected?: number,
    ) =>
      enqueue(id, (runtime) => {
        const job = find(id)!

        if (typeof expected === 'number') assertWorkflowRevision(job, expected)

        if (
          'status' in changes ||
          'activities' in changes ||
          'stage_details' in changes ||
          'interview_sub_stages' in changes
        )
          throw new Error('流程状态和内容必须使用流程保存动作')

        return writePatch(id, runtime, changes)
      }),
    prepareWorkflowCommand: async (id: string) => {
      const runtime = runtimeFor(id)

      if (runtime.deleting) throw new Error('该职位正在删除')

      await flushWorkflow(id)

      const job = find(id)

      if (!job || !core.isLive(id, runtime))
        throw new Error('该职位已删除或不可用')
      if (runtime.draft) throw new Error('有新的修改尚未保存，请稍后再操作')

      return {
        status: job.status,
        archived: job.archived ?? false,
        revision: job.workflow_revision,
      }
    },
    flushWorkflow,
    retryWorkflow: flushWorkflow,
    hasPendingWorkflow: () =>
      [...runtimes.values()].some((job) => job.draft || job.saving),
    flushPendingWorkflows: () =>
      Promise.allSettled([...runtimes.keys()].map(flushWorkflow)),
    changeJobStatus: (
      id: string,
      target: ApplicationStatus,
      fields: EditableJobFields = {},
      expectedRevision?: number,
    ) =>
      enqueue(id, async (runtime) => {
        if (
          'status' in fields ||
          'stage_details' in fields ||
          'interview_sub_stages' in fields ||
          'activities' in fields
        )
          throw new Error('附加字段不能覆盖流程状态、内容或活动')

        // 在同一串行任务内刷新，不能 enqueue 后再 await 自己后面的队列。
        await persistDirty(id, runtime)

        if (!core.isLive(id, runtime)) throw new Error('该职位已删除或不可用')

        const job = find(id)!

        if (expectedRevision !== undefined)
          assertWorkflowRevision(job, expectedRevision)

        if (job.status === target) {
          if (Object.keys(fields).length) await writePatch(id, runtime, fields)

          return
        }

        // 队列等待期间，岗位可能已经结束，不能绕过恢复或投递所需的用户输入。
        if (decideJobTransition(job, target).kind !== 'change')
          throw new Error('职位状态已变化，请重新选择下一步')

        const at = new Date(core.ports.now())

        const transitioned = transitionJobWorkflow(
          job,
          target,
          trackerBusinessDate(at),
          core.ports.createId,
        )

        await writePatch(id, runtime, {
          ...fields,
          status: transitioned.status,
          stage_details: transitioned.stage_details,
          interview_sub_stages: transitioned.interview_sub_stages,
          activities: appendStatusChangeActivity(job, target, {
            id: core.ports.createId(),
            at: at.toISOString(),
          }),
        })
      }),
    editStageContent: (
      id: string,
      stage: ApplicationStatus,
      patch: Partial<Pick<StageDetail, 'start_date' | 'notes'>>,
      immediate = false,
    ) => {
      const job = find(id)

      if (!job) return

      const details = normalizeJobWorkflow(job).stage_details
      // 展开保存整个条目，保留终态 source_stage 的 undefined / null 语义。
      const content: Partial<Pick<StageDetail, 'start_date' | 'notes'>> = {}

      if ('notes' in patch) content.notes = patch.notes
      if ('start_date' in patch) content.start_date = patch.start_date
      if (!Object.keys(content).length) return

      const updated = details.some((detail) => detail.stage === stage)
        ? details.map((detail) =>
            detail.stage === stage ? { ...detail, ...content } : detail,
          )
        : [
            ...details,
            {
              stage,
              status: '待处理' as const,
              start_date: null,
              notes: '',
              ...content,
            },
          ]

      // 内容编辑可补建旧记录缺失的条目，不创建来源、推进活动或历史状态。
      const next = normalizeJobWorkflow({
        ...job,
        stage_details: updated,
      }).stage_details

      editWorkflow(
        id,
        'stage_details',
        next,
        immediate || 'start_date' in patch,
      )
    },
    editInterviewRound: (
      id: string,
      roundId: string,
      patch: Partial<Pick<InterviewSubStage, 'label' | 'start_date' | 'notes'>>,
      immediate = false,
    ) => {
      const job = find(id)

      if (
        !job ||
        !job.interview_sub_stages.some((round) => round.id === roundId)
      )
        return

      const content: Partial<
        Pick<InterviewSubStage, 'label' | 'start_date' | 'notes'>
      > = {}

      if ('label' in patch) content.label = patch.label
      if ('notes' in patch) content.notes = patch.notes
      if ('start_date' in patch) content.start_date = patch.start_date
      if (!Object.keys(content).length) return

      const next = job.interview_sub_stages.map((round) =>
        round.id === roundId ? { ...round, ...content } : round,
      )

      editWorkflow(
        id,
        'interview_sub_stages',
        normalizeInterviewSubStages(job.status, next),
        immediate || 'start_date' in patch,
      )
    },
    addInterviewRound: (id: string): string | null => {
      const job = find(id)

      if (!job || job.status !== 'interview' || runtimeFor(id).deleting)
        return null

      const roundId = core.ports.createId()

      const order =
        Math.max(-1, ...job.interview_sub_stages.map((round) => round.order)) +
        1

      const next = [
        ...job.interview_sub_stages,
        {
          id: roundId,
          label: `第 ${job.interview_sub_stages.length + 1} 轮面试`,
          status: '进行中' as const,
          start_date: null,
          notes: '',
          order,
        },
      ]

      editWorkflow(
        id,
        'interview_sub_stages',
        normalizeInterviewSubStages(job.status, next),
        true,
      )

      return roundId
    },
    removeInterviewRound: (id: string, roundId: string) => {
      const job = find(id)

      if (!job) return

      const next = job.interview_sub_stages.filter(
        (round) => round.id !== roundId,
      )

      editWorkflow(
        id,
        'interview_sub_stages',
        normalizeInterviewSubStages(job.status, next),
        true,
      )
    },
  }
}
