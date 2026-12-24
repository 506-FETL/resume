import { createShareStore } from '@/store/share'
import useUserStore from '@/store/user'
import {
  readShareManagementPage,
  readShareManagementCounts,
  listResumeShares,
  getResumeShareRecord,
} from '@/modules/share/public/management'
import {
  clearOptionPages,
  invalidateVersionPages,
} from '@/flows/resume/options/pages'

const currentOwner = () => useUserStore.getState().currentUser?.id

const {
  useShareStore,
  resetAccount,
  readShareGeneration,
  preloadManagement,
  clearManagementCache,
} = createShareStore({
  currentOwner,
  readShareManagementPage,
  readShareManagementCounts,
  listResumeShares,
  clearOptionPages,
  invalidateVersionPages,
  loadCreation: () => import('./publication/create'),
  loadPublication: () =>
    import('@/modules/share/public/commands').then(
      ({ publishResumeShareRelease }) => ({ publishResumeShareRelease }),
    ),
  loadOwnerActions: () =>
    import('@/modules/share/public/commands').then(
      ({
        setResumeShareActive,
        updateResumeShareSettings,
        archiveResumeShare,
        deleteResumeShare,
      }) => ({
        getResumeShareRecord,
        setResumeShareActive,
        updateResumeShareSettings,
        archiveResumeShare,
        deleteResumeShare,
      }),
    ),
})

let accountId = currentOwner()

useUserStore.subscribe((state) => {
  const next = state.currentUser?.id

  if (accountId === next) return

  accountId = next
  resetAccount()
})

export { readShareGeneration, preloadManagement, clearManagementCache }

export default useShareStore
