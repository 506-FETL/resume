import { isWorkflowWrite, workflowRevision } from '../../contracts/commands'
import type { PersistenceRuntime } from '../workflow/runtime'
import type { Runtime, JobFieldsPatch } from '../workflow/types'
import { sameValue } from '../workflow/values'
import type { JobApplication } from '../../contracts/jobs'

export function createFieldWrites(core: PersistenceRuntime) {
  const {
    companyJobsChanged,
    updateCompany,
    createTrackerAccountGuard,
    getTrackerAccountScope,
  } = core.ports

  const { find, merge, isLive } = core

  function accept(
    id: string,
    current: JobApplication,
    accepted: JobFieldsPatch,
  ) {
    merge(id, accepted)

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

    return find(id)!
  }

  async function writePatch(
    id: string,
    runtime: Runtime,
    patch: JobFieldsPatch,
  ) {
    const current = find(id)!
    const fields = Object.keys(patch) as (keyof JobFieldsPatch)[]

    if (
      fields.some((key) =>
        [
          'id',
          'user_id',
          'created_at',
          'workflow_revision',
          'workflowLoaded',
        ].includes(key),
      )
    )
      throw new Error('不能修改职位标识或归属信息')
    if (fields.every((key) => sameValue(patch[key], current[key])))
      return current

    const workflow = isWorkflowWrite(patch)

    if (workflow) workflowRevision(current)
    if (patch.status) core.saveState(id, runtime, 'transitioning')

    try {
      const saved = await updateCompany(
        id,
        patch,
        createTrackerAccountGuard(getTrackerAccountScope()),
        current,
      )

      if (!isLive(id, runtime)) throw new Error('该职位已删除或不可用')

      const accepted: JobFieldsPatch = Object.fromEntries(
        fields.map((key) => [key, saved[key]]),
      )

      accepted.updated_at = saved.updated_at

      if (workflow) accepted.workflow_revision = workflowRevision(saved)
      if ('tracker_company_id' in patch) {
        accepted.company = saved.company
        accepted.company_logo = saved.company_logo
      }
      if ('jd_text' in patch) {
        accepted.source = saved.source
        accepted.jd_updated_at = saved.jd_updated_at
      }

      return accept(id, current, accepted)
    } finally {
      if (patch.status) core.saveState(id, runtime, 'idle')
    }
  }

  return { writePatch, accept }
}

export type FieldWrites = ReturnType<typeof createFieldWrites>
