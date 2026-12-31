import type { CollaborationRoute } from './route'
import { useCollaborationStore } from '@/modules/collaboration/store/session'
import useResumeStore from '@/modules/resume/store/form'
import type useUserStore from '@/modules/identity/store'

export function hasLoadedOwnerDocument(id: string, loadedId: string | null) {
  const state = useResumeStore.getState()

  return (
    loadedId === id &&
    state.currentResumeId === id &&
    state.isInitialized &&
    (state.mode === 'offline' || !!state.docManager?.canPersist())
  )
}

export function isActiveHost(
  route: CollaborationRoute,
  authState: ReturnType<typeof useUserStore.getState>,
) {
  const collaborationState = useCollaborationStore.getState()

  return (
    route.kind === 'host-recovery' &&
    collaborationState.role === 'host' &&
    collaborationState.sessionId === route.sessionId &&
    collaborationState.resumeId === route.resumeId &&
    authState.authStatus === 'authenticated' &&
    authState.currentUser !== null &&
    authState.currentUser.id === collaborationState.self?.userId &&
    collaborationState.isSharing
  )
}
