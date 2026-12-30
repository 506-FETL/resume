import type { JobApplication } from '../../contracts/jobs'
import type { Runtime, JobFieldsPatch } from '../workflow/types'
import { normalizeJobWorkflow } from '../../domain/process/workflow'

export function rollbackFields(
  current: JobApplication,
  runtime: Runtime,
  patch: JobFieldsPatch,
  fields: (keyof JobFieldsPatch)[],
  versions: number[],
): JobFieldsPatch {
  const rollback: JobFieldsPatch = {}

  fields.forEach((field, index) => {
    if (runtime.versions[field] === versions[index])
      Object.assign(rollback, { [field]: runtime.baseline[field] })
  })

  // 状态请求中的新输入仍保留，但状态恢复后要重新计算轮次状态。

  if (!('status' in patch)) return rollback
  if (
    runtime.versions.stage_details !== versions[fields.indexOf('stage_details')]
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
          ...(round.label !== submitted?.label ? { label: round.label } : {}),
          ...(round.notes !== submitted?.notes ? { notes: round.notes } : {}),
          ...(round.start_date !== submitted?.start_date
            ? { start_date: round.start_date }
            : {}),
        }
      },
    )
  }

  const normalized = normalizeJobWorkflow({ ...current, ...rollback })

  return {
    ...rollback,
    stage_details: normalized.stage_details,
    interview_sub_stages: normalized.interview_sub_stages,
  }
}
