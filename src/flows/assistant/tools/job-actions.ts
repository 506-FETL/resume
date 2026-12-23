import { createCompany } from '@/composition/tracker/creation'
import {
  getCompanyById,
  getCompanySummaryById,
  listAssistantJobs,
} from '@/composition/tracker/assistant-jobs'
import {
  assertTrackerAccountScope,
  captureJobDeletion,
  createTrackerAccountGuard,
  getTrackerAccountScope,
} from '@/store/tracker/account-scope'
import useTrackerStore from '@/store/tracker'
import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import type {
  CreateJobInput,
  EditableJobFields,
  JobDeletionTarget,
} from '@/modules/tracker/contracts/commands'

// 每次工具调用捕获当时的账户代次，确认卡返回后仍用同一个守卫。
export function captureJobActions() {
  const scope = getTrackerAccountScope()
  const guard = createTrackerAccountGuard(scope)
  const assertCurrent = () => assertTrackerAccountScope(scope)

  async function prepare(id: string) {
    assertCurrent()
    await useTrackerStore.getState().ensureJobLoaded(id)
    assertCurrent()
  }

  return {
    assertCurrent,
    list: () => listAssistantJobs(guard),
    read: (id: string) => getCompanyById(id, guard),
    summary: (id: string) => getCompanySummaryById(id, guard),
    async create(input: CreateJobInput) {
      const result = await createCompany(input, guard)

      useTrackerStore.getState().prependJob(result, scope)

      return result
    },
    async update(
      original: NonNullable<Awaited<ReturnType<typeof getCompanyById>>>,
      status: ApplicationStatus | undefined,
      fields: EditableJobFields,
      expectedRevision?: number,
    ) {
      const { id } = original

      await prepare(id)

      if (status !== undefined)
        await useTrackerStore
          .getState()
          .changeJobStatus(id, status, fields, expectedRevision)
      else if (Object.keys(fields).length)
        await useTrackerStore
          .getState()
          .saveJobFields(id, fields, expectedRevision ?? original)
    },
    async remove(job: Omit<JobDeletionTarget, 'scope'>) {
      await prepare(job.id)
      await useTrackerStore.getState().deleteJob(captureJobDeletion(job, scope))
    },
  }
}
