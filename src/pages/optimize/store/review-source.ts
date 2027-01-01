import { queryOptions } from '@tanstack/react-query'
import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import useUserStore from '@/modules/identity/store'
import type { ResumeToolContext } from '@/modules/optimization/ui/tools/types'
import type { AtsReportsState, createAtsReports } from './reports'

type Selection = Pick<
  AtsReportsState,
  'selectedResumeId' | 'selectedResumeType'
>

export function reviewQuery({
  selectedResumeId: id,
  selectedResumeType: type,
}: Selection) {
  const owner = useUserStore.getState().currentUser?.id
  const target = ['ats-tools', owner, id, type]

  return queryOptions({
    queryKey: target,
    networkMode: type === 'offline' ? 'always' : 'online',
    queryFn: async () => {
      if (!id || !type) throw new Error('请先在上方选择要处理的简历')

      const { fetchResumeDataForAnalysis } =
        await import('../utils/resume-data')

      return fetchResumeDataForAnalysis(id, type === 'offline')
    },
  })
}

export function reviewContext(
  resumeId: Selection['selectedResumeId'],
  resumeType: Selection['selectedResumeType'],
  report: ResumeToolContext['atsConfig'],
  resume: ResumeToolContext['resume'] | undefined,
): ResumeToolContext | null {
  if (!resumeId || !resumeType || !resume) return null

  return {
    resumeId,
    resumeType,
    resume,
    atsConfig: report?.resume_id === resumeId ? report : null,
  }
}

export function createReviewSource(
  get: () => Selection & {
    selection: ReturnType<typeof createAtsReports>['selection']
  },
) {
  return {
    getAdvancedToolResumeContext: () => {
      const state = get()

      return reviewContext(
        state.selectedResumeId,
        state.selectedResumeType,
        state.selection()?.report ?? null,
        client.getQueryData(reviewQuery(state).queryKey),
      )
    },
    setAdvancedToolResumeContext: (context: ResumeToolContext) => {
      const state = get()

      if (
        context.resumeId !== state.selectedResumeId ||
        context.resumeType !== state.selectedResumeType
      )
        return false

      const { queryKey } = reviewQuery(state)

      client.cancelQueries({ queryKey })
      client.setQueryData(queryKey, context.resume)

      return true
    },
    reloadToolContext: () =>
      client.fetchQuery({ ...reviewQuery(get()), staleTime: 0 }),
    invalidateToolContext: (id?: string) =>
      refreshQueries({
        queryKey: id
          ? ['ats-tools', useUserStore.getState().currentUser?.id, id]
          : ['ats-tools'],
      }),
  }
}
