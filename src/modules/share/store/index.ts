import { useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useShallow } from 'zustand/react/shallow'
import { getCurrentPage } from './data/management'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import useQuickShare, { getQuickResumeId } from './quick-dialog'
import { dialogKey, getDialogRows } from './data/readers'
import type { ResumeShareRecord } from '../contracts/share.types'
import { createShareStore } from './state'
import useUserStore from '@/modules/identity/store'
import {
  readShareManagementPage,
  readShareManagementCounts,
} from '@/modules/share/adapters/supabase/management'
import { listResumeShares } from '@/modules/share/adapters/supabase/records'
import { invalidateVersionPages } from '@/modules/resume/flows/options/pages'

const currentOwner = () => useUserStore.getState().currentUser?.id

const {
  useShareStore,
  dialogQuery,
  managementQueries,
  resetAccount,
  readShareGeneration,
  preloadManagement,
  clearManagementCache,
} = createShareStore({
  currentOwner,
  readShareManagementPage,
  readShareManagementCounts,
  listResumeShares,
  invalidateVersionPages,
  loadCreation: () => import('../flows/publication/create'),
  loadPublication: () =>
    import('@/modules/share/adapters/supabase/release-publication').then(
      ({ publishResumeShareRelease }) => ({ publishResumeShareRelease }),
    ),
  loadOwnerActions: () =>
    import('@/modules/share/adapters/supabase/owner-actions').then(
      ({
        setResumeShareActive,
        updateResumeShareSettings,
        archiveResumeShare,
        deleteResumeShare,
      }) => ({
        setResumeShareActive,
        updateResumeShareSettings,
        archiveResumeShare,
        deleteResumeShare,
      }),
    ),
})

function preloadDialog() {
  const resumeId = getQuickResumeId()

  if (!resumeId || !currentOwner()) return

  invalidateVersionPages(resumeId)
  useShareStore.getState().loadDialogShares(resumeId)
}

preloadDialog()

useQuickShare.subscribe(({ target }, previous) => {
  if (previous.target) {
    client.removeQueries({
      queryKey: dialogKey(currentOwner(), previous.target.resumeId),
    })

    useShareStore.setState({
      settingsDialogOpen: false,
      archiveDialogOpen: false,
      deleteDialogOpen: false,
      versionDialogOpen: false,
    })
  }

  if (target) preloadDialog()
})

useUserStore.subscribe((state, previous) => {
  if (state.accountRevision !== previous.accountRevision) resetAccount()
})

export {
  dialogQuery,
  managementQueries,
  readShareGeneration,
  preloadManagement,
  clearManagementCache,
}

const emptyShares: ResumeShareRecord[] = []

export function useDialogShares(resumeId: string | null) {
  const owner = useUserStore((state) => state.currentUser?.id)
  const result = useQuery(dialogQuery(resumeId, owner))

  return {
    shares: result.data ?? emptyShares,
    dialogLoading: result.isFetching,
    dialogError: result.error?.message ?? null,
  }
}

export function useManagementFilters() {
  return useShareStore(
    useShallow(({ pageNumber, pageKeyword, statusFilter, resumeFilters }) => ({
      pageNumber,
      pageKeyword,
      statusFilter,
      resumeFilters,
    })),
  )
}

function subscribeShares(notify: () => void) {
  return client.getQueryCache().subscribe(({ type, query }) => {
    if (type !== 'updated' && type !== 'removed') return

    const domain = query.queryKey[0]

    if (domain === 'share-dialog' || domain === 'share-management') notify()
  })
}

function noSubscription() {
  return () => {}
}

export function useCurrentShare(id: string | null) {
  const owner = useUserStore((state) => state.currentUser?.id)
  const resumeId = useQuickShare((state) => state.target?.resumeId)
  const filters = useManagementFilters()

  // 只订阅缓存，不给已有查询注册新的 queryFn 或刷新策略。
  function read() {
    if (!id || !owner) return null

    const rows = resumeId
      ? getDialogRows(owner, resumeId)
      : getCurrentPage(owner, filters)?.shares

    return rows?.find((record) => record.id === id) ?? null
  }

  return useSyncExternalStore(id ? subscribeShares : noSubscription, read, read)
}

export default useShareStore

export type { ShareStoreState } from './types'
