import useShareStore from '@/store/share'
import {
  clearManagementCache,
  preloadManagement,
} from '@/store/share/data/management'

export function prepareManagementVisit() {
  const state = useShareStore.getState()

  if (!state.managementOpen) preloadManagement(state)

  return () => {
    if (!useShareStore.getState().managementOpen) clearManagementCache()
  }
}
