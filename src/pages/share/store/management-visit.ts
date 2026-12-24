import useShareStore, {
  clearManagementCache,
  preloadManagement,
} from '@/flows/share/store'

export function prepareManagementVisit() {
  const state = useShareStore.getState()

  if (!state.managementOpen) preloadManagement(state)

  return () => {
    if (!useShareStore.getState().managementOpen) clearManagementCache()
  }
}
