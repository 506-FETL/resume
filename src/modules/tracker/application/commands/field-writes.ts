import type { BoardPlacement, JobApplication } from '../../contracts/jobs'
import {
  JobFieldsConflict,
  WorkflowRevisionConflict,
} from '../../contracts/errors'
import { isWorkflowWrite, workflowRevision } from '../../contracts/commands'
import type { PersistenceRuntime } from '../workflow/runtime'
import type { WorkflowDrafts } from './workflow-drafts'
import type { Runtime, JobFieldsPatch, WorkflowField } from '../workflow/types'
import { sameValue } from '../workflow/values'
import { rollbackFields } from './workflow-rollback'

export function createFieldWrites(
  core: PersistenceRuntime,
  drafts: WorkflowDrafts,
) {
  const {
    companyJobsChanged,
    updateCompany,
    moveTrackerJob,
    createTrackerAccountGuard,
    getTrackerAccountScope,
  } = core.ports

  const { find, isLive, merge, bump, requestFlush, enqueue } = core
  const { persistDirty } = drafts

  // 入队时固定依赖，A、B、A 连拖时 B 只能等待第一次 A。
  const pendingNeighbors = (
    id: string,
    { beforeId, afterId }: BoardPlacement,
  ) => {
    const tasks: Promise<void>[] = []

    for (const [other, { placement, task }] of core.get().boardMoves) {
      if (other === beforeId || other === afterId) tasks.push(task)
      // 当前卡也可能是前一次移动的落点。等它用完位置，失败不影响本次移走。
      else if (placement.beforeId === id || placement.afterId === id)
        tasks.push(task.catch(() => {}))
    }

    return tasks
  }

  const writePatch = async (
    id: string,
    runtime: Runtime,
    patch: JobFieldsPatch,
    original?: JobFieldsPatch,
    placement?: BoardPlacement,
    neighbors: Promise<void>[] = [],
  ) => {
    if (
      'board_rank' in patch ||
      'workflow_revision' in patch ||
      'workflowLoaded' in patch ||
      'id' in patch ||
      'created_at' in patch ||
      'user_id' in patch
    )
      throw new Error('不能修改职位标识或归属信息')

    const current = find(id)!
    const changesStatus = 'status' in patch
    const expected = { ...current }

    // 表单、助手确认和排队时保留同一份原值。详情未加载时允许使用已确认的详情原值。
    if (isWorkflowWrite(patch)) {
      workflowRevision(current)
    } else {
      for (const field of Object.keys(patch) as (keyof JobFieldsPatch)[]) {
        const value = original?.[field]

        if (
          value === undefined ||
          patch[field] === undefined ||
          (current[field] !== undefined && !sameValue(current[field], value))
        )
          throw new JobFieldsConflict()

        Object.assign(expected, { [field]: value })
      }
    }

    if (placement) {
      if (placement.source !== current.status)
        throw new Error('职位阶段已变化，请重新拖动。')

      patch = { ...patch, board_rank: placement.rank }
    }

    patch = Object.fromEntries(
      Object.entries(patch).filter(
        ([field, value]) =>
          // 流程 RPC 需要完整的阶段、轮次与活动快照，即使某个数组未变化。
          (placement && field === 'board_rank') ||
          (changesStatus &&
            [
              'status',
              'stage_details',
              'interview_sub_stages',
              'activities',
            ].includes(field)) ||
          !sameValue(current[field as keyof JobApplication], value) ||
          (runtime.dirty.has(field as WorkflowField) &&
            !sameValue(runtime.baseline[field as keyof JobApplication], value)),
      ),
    )

    const fields = Object.keys(patch) as (keyof JobFieldsPatch)[]

    if (!fields.length) return current

    const versions = fields.map((field) => bump(runtime, field))

    // 编辑器持有资料草稿。过早更新筛选字段会让列表切换职位，冲突时草稿也随之卸载。
    const waitForProfile =
      !changesStatus &&
      ('position' in patch ||
        'tracker_company_id' in patch ||
        'location' in patch ||
        'salary' in patch)

    if (!waitForProfile) merge(id, patch)

    fields.forEach((field) => runtime.inFlight.add(field))

    try {
      const guard = createTrackerAccountGuard(getTrackerAccountScope())

      if (placement) await Promise.all(neighbors)

      const saved = placement
        ? await moveTrackerJob(current, placement, patch, guard)
        : await updateCompany(id, patch, guard, expected)

      if (!isLive(id, runtime)) throw new Error('该职位已删除或不可用')

      const accepted: JobFieldsPatch = { updated_at: saved.updated_at }

      if (isWorkflowWrite(patch)) {
        accepted.workflow_revision = workflowRevision(saved)
        runtime.baseline = {
          ...runtime.baseline,
          workflow_revision: accepted.workflow_revision,
        }

        bump(runtime, 'workflow_revision')
      }

      fields.forEach((field, index) => {
        runtime.baseline = { ...runtime.baseline, [field]: saved[field] }

        if (runtime.versions[field] === versions[index])
          Object.assign(accepted, { [field]: saved[field] })
      })

      if ('tracker_company_id' in accepted) {
        bump(runtime, 'company')
        bump(runtime, 'company_logo')
        accepted.company = saved.company
        accepted.company_logo = saved.company_logo
        runtime.baseline = {
          ...runtime.baseline,
          company: saved.company,
          company_logo: saved.company_logo,
        }
      }

      if ('jd_text' in accepted) {
        accepted.source = saved.source
        accepted.jd_updated_at = saved.jd_updated_at
        runtime.baseline = {
          ...runtime.baseline,
          jd_updated_at: saved.jd_updated_at,
          source: saved.source,
        }
      }

      if (
        !placement &&
        saved.board_rank !== undefined &&
        (changesStatus || 'archived' in patch)
      ) {
        bump(runtime, 'board_rank')
        runtime.baseline = { ...runtime.baseline, board_rank: saved.board_rank }
        accepted.board_rank = saved.board_rank
      }

      if (placement && !changesStatus) {
        if (accepted.board_rank && accepted.board_rank !== find(id)?.board_rank)
          merge(id, { board_rank: accepted.board_rank })

        // 筛选结果中从旧游标之后移到前面的卡片，下一页将不再返回。
        const moved = find(id)!

        core.get().rememberJob(moved)

        return moved
      }

      bump(runtime, 'updated_at')
      merge(id, accepted)

      if (accepted.tracker_company_id) {
        core.get().resetCompanyOptions()
        companyJobsChanged(current.tracker_company_id, current.status)

        companyJobsChanged(
          accepted.tracker_company_id,
          undefined,
          current.status,
        )
      } else if (
        ['status', 'archived', 'position', 'recruitment_batch'].some(
          (key) => key in accepted,
        )
      ) {
        companyJobsChanged(
          current.tracker_company_id,
          current.status,
          accepted.status ?? current.status,
        )

        if ('position' in accepted) core.get().resetCompanyOptions()
      }

      return find(id)!
    } catch (error) {
      if (!waitForProfile && isLive(id, runtime)) {
        merge(id, rollbackFields(find(id)!, runtime, patch, fields, versions))
      }

      throw error
    } finally {
      fields.forEach((field) => runtime.inFlight.delete(field))
    }
  }

  const applyTransaction = <K extends keyof JobFieldsPatch>(
    id: string,
    fields: K[],
    save: () => Promise<Pick<JobApplication, K>>,
  ) =>
    enqueue(id, async (runtime) => {
      requestFlush(runtime)
      await persistDirty(id, runtime)

      const original = find(id)!
      const versions = { ...runtime.versions }

      fields.forEach((field) => runtime.inFlight.add(field))

      let saved: Pick<JobApplication, K>

      try {
        saved = await save()
      } finally {
        fields.forEach((field) => runtime.inFlight.delete(field))
      }

      const accepted: JobFieldsPatch = {}

      if (!isLive(id, runtime)) throw new Error('该职位已删除或不可用')

      if (
        'workflow_revision' in saved &&
        (runtime.dirty.size ||
          fields.some((field) => runtime.versions[field] !== versions[field]))
      )
        throw new WorkflowRevisionConflict()

      for (const field of fields) {
        runtime.baseline = { ...runtime.baseline, [field]: saved[field] }

        if (runtime.versions[field] === versions[field])
          Object.assign(accepted, { [field]: saved[field] })
      }

      if ('workflow_revision' in accepted) {
        bump(runtime, 'workflow_revision')
        accepted.workflowLoaded = true
        runtime.baseline = { ...runtime.baseline, workflowLoaded: true }
      }

      merge(id, accepted)

      const current = find(id)!

      if (current.tracker_company_id !== original.tracker_company_id) {
        core.get().resetCompanyOptions()
        companyJobsChanged(original.tracker_company_id, original.status)

        companyJobsChanged(
          current.tracker_company_id,
          undefined,
          current.status,
        )
      } else {
        companyJobsChanged(
          current.tracker_company_id,
          original.status,
          current.status,
        )
      }

      return find(id)!
    })

  return { writePatch, applyTransaction, pendingNeighbors }
}

export type FieldWrites = ReturnType<typeof createFieldWrites>
