import { toast } from 'sonner'
import { stopSession } from '@/modules/collaboration/application/stop-session'
import { leaveCollaborationCommentSession } from '@/modules/collaboration/adapters/connections'
import { createStoppedSessionState } from '@/modules/collaboration/domain/session'
import type {
  CollaborationSessionSetState,
  CollaborationSessionStore,
} from '@/modules/collaboration/contracts/session'
import { getErrorMessage } from './guards'
import { cleanupSession, setPhase } from './lifecycle'
import type { ActiveStopOperation, SessionRuntime } from '../types'

const exitWarnings = {
  host: '[collaboration] best-effort leave failed:',
  guest: '[collaboration] failed to release guest membership:',
}

export function createStopAction(
  runtime: SessionRuntime,
  set: CollaborationSessionSetState,
  get: () => CollaborationSessionStore,
): Pick<CollaborationSessionStore, 'stopSharing'> {
  let activeStopOperation: ActiveStopOperation | null = null

  return {
    stopSharing: async ({ silent, bestEffort } = {}) => {
      const state = get()

      if (!state.role || !state.sessionId || !state.resumeId) {
        // 邀请在鉴权未完成时离开编辑器，不应把全局 store
        // 永久留在 authenticating，否则后续普通简历会被误禁用协作入口。
        if (state.phase === 'authenticating') {
          set(createStoppedSessionState())
        }

        return
      }

      const generation = runtime.generation

      if (
        activeStopOperation?.generation === generation &&
        activeStopOperation.sessionId === state.sessionId
      ) {
        return activeStopOperation.promise
      }

      const sessionId = state.sessionId

      const isCurrentStop = () => {
        const current = get()

        return (
          runtime.generation === generation && current.sessionId === sessionId
        )
      }

      setPhase(set, 'stopping', { error: null })

      const stopPromise = stopSession(
        {
          mode: bestEffort ? 'best-effort' : 'confirmed',
          sessionId,
          resumeId: state.resumeId,
          role: state.role,
          connected: state.isSharing,
          leaseId:
            state.role === 'host'
              ? state.commentHostLeaseId
              : state.commentAccess?.memberLeaseId,
        },
        {
          current: isCurrentStop,
          revoke: leaveCollaborationCommentSession,
          warn: (step, error) => console.warn(exitWarnings[step], error),
          finish(result) {
            if (result.status === 'unconfirmed') {
              setPhase(set, result.phase, {
                error: getErrorMessage(result.error, '关闭协作失败'),
              })

              return
            }

            const cleaned = cleanupSession(runtime, set, get, {
              generation,
              remote: false,
            })

            if (result.status === 'revoked' && cleaned && !silent)
              toast.success(
                state.role === 'host' ? '已关闭实时协作' : '已退出实时协作',
              )
          },
        },
      )

      const operation = { generation, sessionId, promise: stopPromise }

      activeStopOperation = operation

      try {
        await stopPromise
      } finally {
        if (activeStopOperation === operation) {
          activeStopOperation = null
        }
      }
    },
  }
}
