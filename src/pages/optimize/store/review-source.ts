import { queryOptions } from '@tanstack/react-query'
import {
  workspaceQueryClient as client,
  refreshQueries,
} from '@/lib/data/query-client'
import useUserStore from '@/modules/identity/store'
import type { ResumeToolContext } from '@/modules/optimization/ui/tools/types'
import type { AtsReportsState } from './reports'

type Selection = Pick<
  AtsReportsState,
  | 'selectedResumeId'
  | 'selectedResumeType'
  | 'selectedResumeOption'
  | 'currentAtsConfig'
>

export function reviewQuery({
  selectedResumeId: id,
  selectedResumeType: type,
  selectedResumeOption: option,
}: Omit<Selection, 'currentAtsConfig'>) {
  const owner = useUserStore.getState().currentUser?.id
  const version = option?.resume_id === id ? option.updated_at : null
  const target = ['ats-tools', owner, id, type]

  return queryOptions({
    queryKey: [...target, version],
    networkMode: type === 'offline' ? 'always' : 'online',
    // 保存回执先更新版本。保留同一份简历的内容，避免卸载仍在处理保存结果的工具。
    placeholderData: (previous, query) =>
      target.every((part, index) => part === query?.queryKey[index])
        ? previous
        : undefined,
    queryFn: async () => {
      if (!id || !type) throw new Error('请先在上方选择要处理的简历')

      const { fetchResumeDataForAnalysis } =
        await import('../utils/resume-data')

      return fetchResumeDataForAnalysis(id, type === 'offline')
    },
    staleTime: version ? Infinity : undefined,
  })
}

export function reviewContext(
  resumeId: Selection['selectedResumeId'],
  resumeType: Selection['selectedResumeType'],
  report: Selection['currentAtsConfig'],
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

export function createReviewSource(get: () => Selection) {
  return {
    getAdvancedToolResumeContext: () => {
      const state = get()

      return reviewContext(
        state.selectedResumeId,
        state.selectedResumeType,
        state.currentAtsConfig,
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
    resetToolContext: () => client.removeQueries({ queryKey: ['ats-tools'] }),
    invalidateToolContext: (id?: string) =>
      refreshQueries({
        queryKey: id
          ? ['ats-tools', useUserStore.getState().currentUser?.id, id]
          : ['ats-tools'],
      }),
  }
}
