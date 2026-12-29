import { listHistoryResumeOptions } from '@/modules/resume/adapters/supabase/catalog/history'
import { listJobOptionPage } from '@/modules/tracker/adapters/job-options'
import { createOptionWindow } from './option-window'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import useUserStore from '@/store/user'

export const useResumeOptions = createOptionWindow(listHistoryResumeOptions)

export const useJobOptions = createOptionWindow(listJobOptionPage)

export function resetHistoryOptions() {
  useResumeOptions.getState().reset()
  useJobOptions.getState().reset()
}

useUserStore.subscribe((state, previous) => {
  if (state.currentUser?.id !== previous.currentUser?.id) resetHistoryOptions()
})

subscribeResumeReadChanges(() => useResumeOptions.getState().reset())
