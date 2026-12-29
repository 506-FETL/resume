import {
  JobFieldsConflict,
  WorkflowRevisionConflict,
} from '../../contracts/errors'
import { isWorkflowWrite, workflowRevision } from '../../contracts/commands'
import type { PersistenceRuntime } from '../workflow/runtime'
import type { WorkflowDrafts } from './workflow-drafts'
import type { Runtime, JobFieldsPatch, WorkflowField } from '../workflow/types'
import { sameValue } from '../workflow/values'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'

export function createFieldWrites(
  core: PersistenceRuntime,
  drafts: WorkflowDrafts,
) {
  const {
    companyJobsChanged,
    updateCompany,
    createTrackerAccountGuard,
    getTrackerAccountScope,
  } = core.ports

  const { find, isLive, merge, bump, requestFlush, enqueue } = core
  const { persistDirty } = drafts

  const writePatch = async (
    id: string,
    runtime: Runtime,
    patch: JobFieldsPatch,
    original?: JobFieldsPatch,
  ) => {
    if (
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

    patch = Object.fromEntries(
      Object.entries(patch).filter(
        ([field, value]) =>
          // 流程 RPC 需要完整的阶段、轮次与活动快照，即使某个数组未变化。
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

    fields.forEach((field) => runtime.inFlight.add(field))

    // 切阶段等事务回执再展示，避免在尚未成立的阶段上编辑。
    if (changesStatus) core.saveState(id, runtime, 'transitioning')
    else merge(id, patch)

    try {
      const saved = await updateCompany(
        id,
        patch,
        createTrackerAccountGuard(getTrackerAccountScope()),
        expected,
      )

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
      if (!changesStatus && isLive(id, runtime)) {
        const rollback: JobFieldsPatch = {}

        fields.forEach((field, index) => {
          if (runtime.versions[field] === versions[index])
            Object.assign(rollback, { [field]: runtime.baseline[field] })
        })

        merge(id, rollback)
      }

      throw error
    } finally {
      fields.forEach((field) => runtime.inFlight.delete(field))

      if (changesStatus) core.saveState(id, runtime, 'idle')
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

  return { writePatch, applyTransaction }
}

export type FieldWrites = ReturnType<typeof createFieldWrites>
