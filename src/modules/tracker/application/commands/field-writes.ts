import { isWorkflowWrite, workflowRevision } from '../../contracts/commands'
import type { PersistenceRuntime } from '../workflow/runtime'
import type { JobFieldsPatch } from '../workflow/types'
import { WorkflowRevisionConflict } from '../../contracts/errors'
import { sameValue } from '../workflow/values'
import type { JobApplication } from '../../contracts/jobs'

export function createFieldWrites(core: PersistenceRuntime) {
  const { companyJobsChanged, updateCompany } = core.ports

  const { merge, requireJob } = core

  function accept(current: JobApplication, accepted: JobFieldsPatch) {
    const merged = merge(current, accepted)

    if (accepted.tracker_company_id) {
      core.get().resetCompanyOptions()
      companyJobsChanged(current.tracker_company_id, current.status)

      companyJobsChanged(accepted.tracker_company_id, undefined, current.status)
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

    return merged
  }

  async function writePatch(
    target: string | JobApplication,
    patch: JobFieldsPatch,
  ) {
    const current = typeof target === 'string' ? requireJob(target) : target
    const { id } = current
    const runtime = core.runtimes.get(id)

    if (runtime?.deleting) throw new Error('该职位正在删除')

    const fields = Object.keys(patch) as (keyof JobFieldsPatch)[]

    if (fields.every((key) => sameValue(patch[key], current[key])))
      return current

    const workflow = isWorkflowWrite(patch)

    if (workflow && current.workflowLoaded === false)
      throw new WorkflowRevisionConflict()
    if (runtime && patch.status) core.saveState(id, runtime, 'transitioning')

    try {
      const saved = await updateCompany(id, patch, current)

      if (workflow) workflowRevision(saved)
      else if (
        core.ports.owner() !== current.user_id ||
        core.runtimes.get(id)?.deleting ||
        (runtime && core.runtimes.get(id) !== runtime)
      )
        return { ...current, ...saved }

      const latest = workflow
        ? requireJob(id, runtime)
        : (core.find(id) ?? current)

      return accept(latest, saved)
    } finally {
      if (runtime && patch.status) core.saveState(id, runtime, 'idle')
    }
  }

  return { writePatch, accept }
}

export type FieldWrites = ReturnType<typeof createFieldWrites>
