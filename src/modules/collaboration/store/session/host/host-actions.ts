import { toast } from 'sonner'
import { createCollaborationSessionId } from '@/modules/collaboration/adapters/connections'
import type {
  CollaborationSessionSetState,
  CollaborationSessionStore,
} from '@/modules/collaboration/contracts/session'
import { getErrorMessage } from '../lifecycle/guards'
import { createHostConnector } from './host-connection'
import type { SessionRuntime } from '../types'

export function createHostActions(
  runtime: SessionRuntime,
  set: CollaborationSessionSetState,
  get: () => CollaborationSessionStore,
): Pick<CollaborationSessionStore, 'startSharing' | 'resumeHosting'> {
  const connectHostSession = createHostConnector(runtime, set, get)

  return {
    startSharing: async (params) => {
      if (get().isConnecting) return
      if (get().sessionId) await get().stopSharing({ silent: true })

      try {
        await connectHostSession(
          { ...params, sessionId: createCollaborationSessionId() },
          'start',
        )

        toast.success('已开启实时协作', {
          description: '现在可以将链接分享给他人了',
        })
      } catch (error) {
        toast.error(getErrorMessage(error, '开启协作失败'))

        throw error
      }
    },
    resumeHosting: async (params) => {
      if (get().isConnecting && get().phase !== 'authenticating') return
      if (get().commentAccess) {
        await get().stopSharing({ silent: true, bestEffort: true })
      }

      try {
        await connectHostSession(params, 'resume')
        toast.success('已恢复实时协作', { description: '协作者可以继续编辑' })
      } catch (error) {
        toast.error(getErrorMessage(error, '恢复协作失败'))

        throw error
      }
    },
  }
}
