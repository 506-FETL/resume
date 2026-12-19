import type { BoardPlacement } from '@/features/tracker/board-order'
import { moveTrackerJob } from '@/lib/supabase/resume/company/move-job'
import { companyJobsChanged } from '@/features/tracker/company-reads'
import type { PersistenceRuntime } from './runtime'
import type { WorkflowDrafts } from './workflow-drafts'
import type { Runtime, JobFieldsPatch, WorkflowField } from './types'
import { sameValue } from './values'
import type { JobApplication } from '@/features/tracker/types'
import { updateCompany } from '@/lib/supabase/resume/company/mutations'
import {
  createTrackerAccountGuard,
  getTrackerAccountScope,
} from '@/features/tracker/account-scope'
import { normalizeJobWorkflow } from '@/features/tracker/workflow'

export function createFieldWrites(
  core: PersistenceRuntime,
  drafts: WorkflowDrafts,
) {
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
    placement?: BoardPlacement,
    neighbors: Promise<void>[] = [],
  ) => {
    if ('id' in patch || 'created_at' in patch || 'user_id' in patch)
      throw new Error('不能修改职位标识或归属信息')

    const current = find(id)!
    const changesStatus = 'status' in patch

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

    merge(id, patch)
    fields.forEach((field) => runtime.inFlight.add(field))

    try {
      const guard = createTrackerAccountGuard(getTrackerAccountScope())

      if (placement) await Promise.all(neighbors)

      const saved = placement
        ? await moveTrackerJob(current, placement, patch, guard)
        : await updateCompany(id, patch, guard, current)

      if (!isLive(id, runtime)) throw new Error('该职位已删除或不可用')

      const accepted: JobFieldsPatch = { updated_at: saved.updated_at }

      fields.forEach((field, index) => {
        runtime.baseline = { ...runtime.baseline, [field]: saved[field] }

        if (runtime.versions[field] === versions[index])
          Object.assign(accepted, { [field]: saved[field] })
      })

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
        runtime.baseline.board_rank = saved.board_rank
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

      if (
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
      if (isLive(id, runtime)) {
        const rollback: JobFieldsPatch = {}

        fields.forEach((field, index) => {
          if (runtime.versions[field] === versions[index])
            Object.assign(rollback, { [field]: runtime.baseline[field] })
        })

        // 状态请求中的新输入仍保留，但状态恢复后要重新计算轮次状态。
        const current = find(id)!

        if ('status' in patch) {
          if (
            runtime.versions.stage_details !==
            versions[fields.indexOf('stage_details')]
          ) {
            // 首次进入已结束时条目可能只存在于乐观请求中；保留随后输入的内容，
            // 以弱态空条目作为回滚基线，移除失败转换创造的来源和历史标记。
            const newContentStages = current.stage_details
              .filter((detail) => {
                if (
                  runtime.baseline.stage_details.some(
                    (base) => base.stage === detail.stage,
                  )
                )
                  return false

                const submitted = patch.stage_details?.find(
                  (item) => item.stage === detail.stage,
                )

                return (
                  detail.notes !== (submitted?.notes ?? '') ||
                  detail.start_date !== (submitted?.start_date ?? null)
                )
              })
              .map((detail) => ({
                stage: detail.stage,
                status: '待处理' as const,
                start_date: null,
                notes: '',
              }))

            rollback.stage_details = [
              ...runtime.baseline.stage_details,
              ...newContentStages,
            ].map((detail) => {
              const draft = current.stage_details.find(
                (item) => item.stage === detail.stage,
              )

              const submitted = patch.stage_details?.find(
                (item) => item.stage === detail.stage,
              )

              return {
                ...detail,
                ...(draft && draft.notes !== submitted?.notes
                  ? { notes: draft.notes }
                  : {}),
                ...(draft && draft.start_date !== submitted?.start_date
                  ? { start_date: draft.start_date }
                  : {}),
              }
            })
          }
          if (
            runtime.versions.interview_sub_stages !==
            versions[fields.indexOf('interview_sub_stages')]
          ) {
            rollback.interview_sub_stages = current.interview_sub_stages.map(
              (round) => {
                const base = runtime.baseline.interview_sub_stages.find(
                  (item) => item.id === round.id,
                )

                const submitted = patch.interview_sub_stages?.find(
                  (item) => item.id === round.id,
                )

                if (!base) return round

                return {
                  ...base,
                  ...(round.label !== submitted?.label
                    ? { label: round.label }
                    : {}),
                  ...(round.notes !== submitted?.notes
                    ? { notes: round.notes }
                    : {}),
                  ...(round.start_date !== submitted?.start_date
                    ? { start_date: round.start_date }
                    : {}),
                }
              },
            )
          }
        }

        if (placement && !changesStatus) {
          merge(id, rollback)

          throw error
        }

        const normalized = normalizeJobWorkflow({ ...current, ...rollback })

        merge(id, {
          ...rollback,
          stage_details: normalized.stage_details,
          interview_sub_stages: normalized.interview_sub_stages,
        })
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
      const saved = await save()
      const accepted: JobFieldsPatch = {}

      if (!isLive(id, runtime)) throw new Error('该职位已删除或不可用')

      for (const field of fields) {
        runtime.baseline = { ...runtime.baseline, [field]: saved[field] }

        if (runtime.versions[field] === versions[field])
          Object.assign(accepted, { [field]: saved[field] })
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
