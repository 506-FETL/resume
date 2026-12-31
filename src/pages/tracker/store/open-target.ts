import { toast } from 'sonner'
import useTrackerStore from '@/modules/tracker/store'
import { getTrackerErrorMessage } from '@/modules/tracker/contracts/errors'

export async function openTrackerTarget(id: string) {
  try {
    const state = useTrackerStore.getState()

    if (!state.findJob(id)) await state.ensureJobLoaded(id)

    const latest = useTrackerStore.getState()
    const target = latest.findJob(id)

    if (target) latest.openJobDrawer(target)
  } catch (error) {
    toast.error('打开岗位失败', {
      description: getTrackerErrorMessage(error),
    })
  }
}
