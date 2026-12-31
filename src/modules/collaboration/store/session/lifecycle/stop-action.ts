import { toast } from 'sonner'
import { leaveCollaborationCommentSession } from '@/modules/collaboration/adapters/connections'
import type {
  CollaborationSessionSetState,
  CollaborationSessionStore,
} from '@/modules/collaboration/contracts/session'
import { getErrorMessage } from '@/utils/error'
import { cleanupSession, setPhase } from './lifecycle'
import type { SessionRuntime } from '../types'

export function releaseSession(
  sessionId: string,
  resumeId: string,
  memberLeaseId?: string,
) {
  leaveCollaborationCommentSession({
    sessionId,
    resumeId,
    ...(memberLeaseId && { memberLeaseId }),
  }).catch((error) => {
    console.warn(
      memberLeaseId
        ? '[collaboration] failed to release guest membership:'
        : '[collaboration] best-effort leave failed:',
      error,
    )
  })
}

export function createStopAction(
  runtime: SessionRuntime,
  set: CollaborationSessionSetState,
  get: () => CollaborationSessionStore,
): Pick<CollaborationSessionStore, 'stopSharing'> {
  let stopping: Promise<void> | undefined

  return {
    async stopSharing({ silent, bestEffort } = {}) {
      const { role, sessionId, resumeId, phase, commentAccess, isSharing } =
        get()

      if (phase === 'stopping') return stopping

      const generation = runtime.generation

      if (sessionId && resumeId) {
        if (commentAccess)
          releaseSession(sessionId, resumeId, commentAccess.memberLeaseId)
        if (role === 'host' && phase !== 'connecting') {
          if (bestEffort) releaseSession(sessionId, resumeId)
          else {
            setPhase(set, 'stopping')

            stopping = leaveCollaborationCommentSession({
              sessionId,
              resumeId,
            }).then(({ revoked }) => {
              if (!revoked) throw new Error('服务端未确认关闭协作，请重试')
            })

            try {
              await stopping
            } catch (error) {
              if (generation !== runtime.generation) return

              setPhase(set, isSharing ? 'connected' : 'error', {
                error: getErrorMessage(error, '关闭协作失败'),
              })

              throw error
            }
          }
        }
      }
      if (
        cleanupSession(runtime, set, get, { generation, remote: false }) &&
        isSharing &&
        !silent
      )
        toast.success(role === 'host' ? '已关闭实时协作' : '已退出实时协作')
    },
  }
}
