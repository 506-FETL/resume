import useShareStore, {
  clearManagementCache,
  preloadManagement,
} from '@/modules/share/flows/store'

export function prepareManagementVisit() {
  const state = useShareStore.getState()

  if (!state.managementOpen) preloadManagement(state)

  return () => {
    if (!useShareStore.getState().managementOpen) clearManagementCache()
  }
}
