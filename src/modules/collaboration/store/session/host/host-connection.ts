import { CollaborationOperationError } from '@/modules/collaboration/contracts/errors'
import {
  connectDocumentSession,
  leaveCollaborationCommentSession,
  registerCollaborationCommentSession,
} from '@/modules/collaboration/adapters/connections'
import { createConnectedSessionState } from '@/modules/collaboration/domain/session'
import type {
  CollaborationSessionSetState,
  CollaborationSessionStore,
  JoinShareParams,
} from '@/modules/collaboration/contracts/session'
import { getErrorMessage } from '../lifecycle/guards'
import { cleanupSession, setPhase } from '../lifecycle/lifecycle'
import { loadRichTextCollabStore, startRichTextSession } from '../rich-text'
import type { SessionRuntime } from '../types'

export function createHostConnector(
  runtime: SessionRuntime,
  set: CollaborationSessionSetState,
  get: () => CollaborationSessionStore,
) {
  return async (params: JoinShareParams, mode: 'start' | 'resume') => {
    const generation = ++runtime.generation
    const docManager = runtime.readDocument().docManager
    let hostLeaseId: string | null = null

    const isCurrent = () => runtime.generation === generation

    const assertCurrent = () => {
      if (!isCurrent() || get().phase === 'error') {
        throw new CollaborationOperationError('协作会话已切换', {
          code: 'session_changed',
        })
      }
    }

    setPhase(set, mode === 'start' ? 'syncing' : 'authorizing', {
      role: 'host',
      sessionId: params.sessionId,
      resumeId: params.resumeId,
      commentAccess: null,
      commentHostLeaseId: null,
      error: null,
      shareEndedByRemote: false,
    })

    try {
      if (!docManager?.isInitialized()) {
        throw new Error('文档尚未初始化，无法开启协作')
      }
      if (!docManager.canPersist()) {
        throw new Error('共享文档不能恢复为协作发起者')
      }

      const loadedRichTextStore = await loadRichTextCollabStore()

      assertCurrent()
      runtime.richTextStore = loadedRichTextStore

      if (mode === 'start') {
        await runtime.readDocument().syncToSupabase()

        assertCurrent()

        const resumeState = runtime.readDocument()

        if (
          resumeState.docManager !== docManager ||
          resumeState.currentResumeId !== params.resumeId
        ) {
          throw new CollaborationOperationError('协作简历已切换', {
            code: 'session_changed',
          })
        }
        if (resumeState.syncError) {
          throw new Error(`共享前保存简历失败：${resumeState.syncError}`)
        }

        setPhase(set, 'authorizing')
      }

      const registration = await registerCollaborationCommentSession({
        sessionId: params.sessionId,
        resumeId: params.resumeId,
      })

      hostLeaseId = registration.hostLeaseId
      assertCurrent()
      setPhase(set, 'connecting', { commentHostLeaseId: hostLeaseId })

      const result = await connectDocumentSession({
        ...params,
        role: 'host',
        getState: get,
        setState: set,
        getDocumentManager: () => runtime.readDocument().docManager,
        isCurrentSession: isCurrent,
      })

      try {
        assertCurrent()

        await startRichTextSession(runtime, result, mode === 'start', () =>
          get().stopSharing({ silent: true, bestEffort: true }),
        )

        assertCurrent()
      } catch (error) {
        docManager.disableCollaboration(result.activationId)

        throw error
      }

      set(createConnectedSessionState(result))
    } catch (error) {
      // 恢复失败时，其他协作者仍可继续使用原会话。
      if (hostLeaseId && mode === 'start') {
        try {
          await leaveCollaborationCommentSession({
            sessionId: params.sessionId,
            resumeId: params.resumeId,
            hostLeaseId,
          })
        } catch (revokeError) {
          console.warn(
            '[collaboration] failed to revoke incomplete host session:',
            revokeError,
          )
        }
      }

      cleanupSession(runtime, set, get, {
        generation,
        remote: false,
        error: getErrorMessage(error, '建立协作会话失败'),
      })

      throw error
    }
  }
}
