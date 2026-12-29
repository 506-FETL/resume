import { WORKFLOW_FIELDS } from '../../contracts/commands'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import type { PersistenceRuntime } from '../workflow/runtime'

const workflowFields = [
  ...WORKFLOW_FIELDS,
  'workflow_revision',
  'workflowLoaded',
] as const

const revisionFields = [
  'source',
  'jd_text',
  'jd_updated_at',
  'contacts',
] as const

/** 摘要可以刷新卡片。已读取的正文只在版本相同时复用，进行中的字段写入由原队列处理。 */
export function createPageMerge(
  core: PersistenceRuntime,
  owner: string | null,
) {
  const before = new Map(core.get().jobs.map((job) => [job.id, job]))
  const generations = new Map(core.generations)

  const versions = new Map(
    [...core.runtimes].map(([id, runtime]) => [
      id,
      {
        versions: { ...runtime.versions },
        inFlight: new Set(runtime.inFlight),
      },
    ]),
  )

  return (batch: JobApplication[], archived: boolean, ids: Set<string>) => {
    const current = new Map(core.get().jobs.map((job) => [job.id, job]))
    const result = new Set(ids)

    for (const row of batch) {
      if (row.user_id !== owner || core.deleted.has(row.id)) continue

      const job = current.get(row.id)
      const old = before.get(row.id)
      let next = row

      if (job) {
        if (
          core.generations.get(row.id) !== generations.get(row.id) ||
          (old && old.updated_at !== job.updated_at)
        )
          next = job
        else {
          const runtime = core.runtimes.get(row.id)
          const start = versions.get(row.id)

          next = { ...row }

          if (job.updated_at === row.updated_at) {
            for (const field of revisionFields)
              Object.assign(next, { [field]: job[field] })
          }

          const edited = new Set<keyof JobApplication>([
            ...(runtime?.dirty ?? []),
            ...(runtime?.inFlight ?? []),
            ...(start?.inFlight ?? []),
          ])

          if (runtime) {
            for (const key of Object.keys(
              runtime.versions,
            ) as (keyof JobApplication)[])
              if (runtime.versions[key] !== start?.versions[key])
                edited.add(key)
          }
          // 服务端只给流程摘要。当前打开或正在编辑的完整流程要和它的修订号一起保留。
          if (
            job.workflow_revision !== undefined &&
            ((row.workflow_revision !== undefined &&
              job.workflow_revision >= row.workflow_revision) ||
              (core.get().drawerOpen &&
                core.get().selectedJob?.id === job.id &&
                job.workflowLoaded !== false) ||
              workflowFields.some((field) => edited.has(field)))
          )
            for (const field of workflowFields) edited.add(field)

          if (runtime) {
            const baseline = { ...runtime.baseline, ...next }

            for (const key of edited)
              Object.assign(baseline, { [key]: runtime.baseline[key] })
            runtime.baseline = baseline
          }

          for (const key of edited) Object.assign(next, { [key]: job[key] })
        }
      }
      if (next.archived === archived) result.add(next.id)

      current.set(row.id, next)
    }

    core.set((state) => ({
      jobs: [...current.values()],
      selectedJob: state.selectedJob
        ? (current.get(state.selectedJob.id) ?? state.selectedJob)
        : null,
    }))

    return result
  }
}
