import { submissionState } from '@/modules/tracker/domain/process/submissions'
import { getJobSubmissionMaterial } from '@/composition/tracker/material'
import {
  getJobSubmissionJd,
  getJobSubmissionState,
  listJobSubmissionRevisions,
} from '@/composition/tracker/submissions'
import {
  createTrackerAccountGuard,
  getTrackerAccountScope,
  isTrackerAccountScopeCurrent,
} from '@/store/tracker/account-scope'
import type {
  JobSubmission,
  JobSubmissionMaterial,
  JobSubmissionState,
  SubmissionRevision,
} from '@/modules/tracker/contracts/submissions'
import {
  getTrackerErrorMessage,
  TrackerProcessError,
  type TrackerFailure,
} from '@/modules/tracker/contracts/errors'

export interface SubmissionResource<T = JobSubmissionState> {
  data: T | null
  loading: boolean
  error: string | null
  reason: TrackerFailure | null
  revision: number
}

interface SubmissionData {
  submissionsByJob: JobSubmissionState
  submissionJdsById: Awaited<ReturnType<typeof getJobSubmissionJd>>
  submissionHistoriesById: SubmissionRevision[]
  submissionMaterialsByKey: JobSubmissionMaterial
}

type SubmissionResources = {
  [K in keyof SubmissionData]: Record<
    string,
    SubmissionResource<SubmissionData[K]>
  >
}

export function submissionMaterialKey(recordId: string, revisionId?: string) {
  return `${recordId}:${revisionId ?? 'current'}`
}

function invalidateResource<T>(resource?: SubmissionResource<T>) {
  return {
    data: null,
    loading: false,
    error: null,
    reason: null,
    revision: (resource?.revision ?? 0) + 1,
  }
}

export function createTrackerSubmissions(
  get: () => SubmissionResources,
  set: (
    update:
      | Partial<SubmissionResources>
      | ((state: SubmissionResources) => Partial<SubmissionResources>),
  ) => void,
) {
  const loadResource = async <K extends keyof SubmissionData>(
    collection: K,
    key: string,
    load: (
      guard: ReturnType<typeof createTrackerAccountGuard>,
    ) => Promise<SubmissionData[K]>,
  ) => {
    const scope = getTrackerAccountScope()
    const cached = get()[collection][key]
    const revision = cached?.revision ?? 0

    if (cached?.data || cached?.loading) return

    const write = (
      resource: Omit<SubmissionResource<SubmissionData[K]>, 'revision'>,
    ) => {
      if (!isTrackerAccountScopeCurrent(scope)) return
      if ((get()[collection][key]?.revision ?? 0) !== revision) return

      set(
        (state) =>
          ({
            [collection]: {
              ...state[collection],
              [key]: { ...resource, revision },
            },
          }) as Partial<SubmissionResources>,
      )
    }

    write({ data: null, loading: true, error: null, reason: null })

    try {
      const data = await load(createTrackerAccountGuard(scope))

      write({ data, loading: false, error: null, reason: null })
    } catch (cause) {
      write({
        data: null,
        loading: false,
        error: getTrackerErrorMessage(cause),
        reason: cause instanceof TrackerProcessError ? cause.reason : 'unknown',
      })
    }
  }

  return {
    submissionsByJob: {} as SubmissionResources['submissionsByJob'],
    submissionJdsById: {} as SubmissionResources['submissionJdsById'],
    submissionHistoriesById:
      {} as SubmissionResources['submissionHistoriesById'],
    submissionMaterialsByKey:
      {} as SubmissionResources['submissionMaterialsByKey'],
    notifySubmissionChanged: (
      record: JobSubmission,
      records?: JobSubmission[],
    ) =>
      set((state) => {
        const previous = state.submissionsByJob[record.job_id]
        const cached = previous?.data

        const rows =
          records ??
          (cached?.kind === 'ready'
            ? [cached.primary, ...cached.legacy]
            : cached?.kind === 'needs-resolution'
              ? cached.legacy
              : [])

        const updated = [record, ...rows.filter((row) => row.id !== record.id)]
        const materialKey = submissionMaterialKey(record.id)
        const data = submissionState(updated)

        return {
          submissionsByJob: {
            ...state.submissionsByJob,
            [record.job_id]: { ...invalidateResource(previous), data },
          },
          submissionHistoriesById: {
            ...state.submissionHistoriesById,
            [record.id]: invalidateResource(
              state.submissionHistoriesById[record.id],
            ),
          },
          submissionMaterialsByKey: {
            ...state.submissionMaterialsByKey,
            [materialKey]: invalidateResource(
              state.submissionMaterialsByKey[materialKey],
            ),
          },
        }
      }),
    loadSubmissionJd: (recordId: string) =>
      loadResource('submissionJdsById', recordId, (guard) =>
        getJobSubmissionJd(recordId, guard),
      ),
    loadSubmissions: (jobId: string) =>
      loadResource('submissionsByJob', jobId, (guard) =>
        getJobSubmissionState(jobId, guard),
      ),
    loadSubmissionHistory: (recordId: string) =>
      loadResource('submissionHistoriesById', recordId, (guard) =>
        listJobSubmissionRevisions(recordId, guard),
      ),
    loadSubmissionMaterial: (recordId: string, revisionId?: string) =>
      loadResource(
        'submissionMaterialsByKey',
        submissionMaterialKey(recordId, revisionId),
        (guard) => getJobSubmissionMaterial(recordId, guard, revisionId),
      ),
  }
}
