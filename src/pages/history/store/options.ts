import { queryOptions } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { listHistoryResumeOptions } from '@/modules/resume/adapters/supabase/catalog/history'
import {
  listJobOptionPage,
  listJobOptions,
} from '@/modules/tracker/adapters/job-options'
import { optionQuery, useOptionWindow } from './option-window'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import useUserStore from '@/modules/identity/store'

const resumeQuery = (owner: string, probe: boolean) =>
  optionQuery(['resume'], owner, listHistoryResumeOptions, probe ? 'probe' : 0)

export const preloadResumeOptions = (owner: string) =>
  client.prefetchInfiniteQuery(resumeQuery(owner, true))

export function useResumeOptions(probe = false) {
  const owner = useUserStore((s) => s.currentUser?.id ?? '')

  return useOptionWindow(resumeQuery(owner, probe), Boolean(owner && probe))
}

export function useJobOptions() {
  const owner = useUserStore((s) => s.currentUser?.id ?? '')

  return useOptionWindow(optionQuery(['jobs'], owner, listJobOptionPage))
}

export function jobSummaryQuery(owner: string, companyId: string) {
  return queryOptions({
    queryKey: ['history-options', 'job', owner, companyId],
    queryFn: () => listJobOptions(companyId),
  })
}

export function resetHistoryOptions() {
  client.removeQueries({ queryKey: ['history-options'] })
}

useUserStore.subscribe((state, previous) => {
  if (state.currentUser?.id !== previous.currentUser?.id) resetHistoryOptions()
})

subscribeResumeReadChanges(() =>
  client.resetQueries({ queryKey: ['history-options', 'resume'] }),
)
