import { createShareStore } from '@/store/share'
import useUserStore from '@/store/user'
import {
  readShareManagementPage,
  readShareManagementCounts,
} from '@/modules/share/adapters/supabase/management'
import { listResumeShares } from '@/modules/share/adapters/supabase/records'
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
    import('@/modules/share/adapters/supabase/release-publication'),
  loadOwnerActions: () =>
    import('@/modules/share/adapters/supabase/owner-actions'),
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
