import { create } from 'zustand'
import { createInitialCollaborationSessionState } from '@/modules/collaboration/domain/session'
import type { CollaborationSessionStore } from '@/modules/collaboration/contracts/session'
import { createGuestActions } from './guest/guest-actions'
import { createHostActions } from './host/host-actions'
import { cleanupSession, setPhase } from './lifecycle/lifecycle'
import { createStopAction } from './lifecycle/stop-action'
import type { SessionRuntime } from './types'

export function createCollaborationStore(
  readDocument: SessionRuntime['readDocument'],
) {
  return create<CollaborationSessionStore>()((set, get) => {
    const runtime: SessionRuntime = {
      readDocument,
      generation: 0,
      richTextStore: null,
      unregisterRichTextExternalHook: null,
      stopLeaseMonitor: null,
      pendingGuestMembership: null,
    }

    return {
      ...createInitialCollaborationSessionState(),
      ...createHostActions(runtime, set, get),
      ...createGuestActions(runtime, set, get),
      ...createStopAction(runtime, set, get),
      markInviteAuthenticating: () => {
        setPhase(set, 'authenticating', {
          error: null,
          shareEndedByRemote: false,
        })
      },
      handleRemoteShareEnd: () => {
        const state = get()

        if (state.role !== 'guest') {
          return
        }

        cleanupSession(runtime, set, get, {
          generation: runtime.generation,
          remote: true,
        })
      },
      acknowledgeRemoteShareEnd: () => {
        if (get().shareEndedByRemote) {
          set({ shareEndedByRemote: false })
        }
      },
    }
  })
}
