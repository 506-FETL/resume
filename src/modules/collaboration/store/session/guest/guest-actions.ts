import { CollaborationOperationError } from '@/modules/collaboration/contracts/errors'
import {
  connectDocumentSession,
  joinCollaborationCommentSession,
  leaveCollaborationCommentSession,
  renewCollaborationCommentSession,
} from '@/modules/collaboration/adapters/connections'
import { createConnectedSessionState } from '@/modules/collaboration/domain/session'
import type {
  CollaborationSessionSetState,
  CollaborationSessionStore,
} from '@/modules/collaboration/contracts/session'
import { assertPreparedSession, getErrorMessage } from '../lifecycle/guards'
import { startGuestLease } from './guest-lease'
import { cleanupSession, setPhase } from '../lifecycle/lifecycle'
import { loadRichTextCollabStore, startRichTextSession } from '../rich-text'
import type { SessionRuntime } from '../types'

async function releaseGuestMembership(
  sessionId: string,
  resumeId: string,
  memberLeaseId: string,
) {
  try {
    await leaveCollaborationCommentSession({
      sessionId,
      resumeId,
      memberLeaseId,
    })
  } catch (error) {
    console.warn('[collaboration] failed to release guest membership:', error)
  }
}

export function createGuestActions(
  runtime: SessionRuntime,
  set: CollaborationSessionSetState,
  get: () => CollaborationSessionStore,
): Pick<
  CollaborationSessionStore,
  | 'prepareGuestSession'
  | 'markGuestSessionHydrating'
  | 'connectPreparedGuestSession'
  | 'abortPreparedGuestSession'
  | 'refreshCommentAccess'
> {
  return {
    prepareGuestSession: async (params) => {
      if (get().commentAccess || get().commentHostLeaseId) {
        await get().stopSharing({ silent: true, bestEffort: true })
      }

      const generation = ++runtime.generation
      const memberLeaseId = crypto.randomUUID()

      setPhase(set, 'authorizing', {
        role: 'guest',
        sessionId: params.sessionId,
        resumeId: params.resumeId,
        commentAccess: null,
        commentHostLeaseId: null,
        error: null,
        shareEndedByRemote: false,
      })

      try {
        const authorization = await joinCollaborationCommentSession({
          sessionId: params.sessionId,
          resumeId: params.resumeId,
          memberLeaseId,
        })

        const prepared = { ...params, generation, authorization }

        if (
          generation !== runtime.generation ||
          authorization.commentAccess.role === 'viewer'
        ) {
          releaseGuestMembership(
            params.sessionId,
            params.resumeId,
            memberLeaseId,
          )

          assertPreparedSession(prepared, runtime.generation, get)

          throw new Error('当前邀请仅允许查看，请使用只读分享链接')
        }

        set({ commentAccess: authorization.commentAccess })

        return prepared
      } catch (error) {
        if (generation === runtime.generation) {
          setPhase(set, 'error', {
            error: getErrorMessage(error, '协作邀请鉴权失败'),
          })
        }

        throw error
      }
    },
    markGuestSessionHydrating: (prepared) => {
      assertPreparedSession(prepared, runtime.generation, get)

      setPhase(set, 'hydrating')
    },
    connectPreparedGuestSession: async (prepared) => {
      assertPreparedSession(prepared, runtime.generation, get)

      const docManager = runtime.readDocument().docManager

      if (!docManager?.isInitialized() || docManager.canPersist()) {
        throw new CollaborationOperationError(
          '共享简历尚未通过鉴权快照完成加载',
          {
            code: 'collaboration_document_not_hydrated',
          },
        )
      }

      setPhase(set, 'connecting')

      const loadedRichTextStore = await loadRichTextCollabStore()

      assertPreparedSession(prepared, runtime.generation, get)
      runtime.richTextStore = loadedRichTextStore

      const result = await connectDocumentSession({
        ...prepared,
        role: 'guest',
        getState: get,
        setState: set,
        getDocumentManager: () => runtime.readDocument().docManager,
        isCurrentSession: () => runtime.generation === prepared.generation,
      })

      try {
        assertPreparedSession(prepared, runtime.generation, get)

        await startRichTextSession(runtime, result, false, () =>
          get().stopSharing({ silent: true, bestEffort: true }),
        )

        assertPreparedSession(prepared, runtime.generation, get)
      } catch (error) {
        // 等待富文本握手时可能已连接下一份邀请，只释放本次激活。
        docManager.disableCollaboration(result.activationId)

        throw error
      }

      set(createConnectedSessionState(result))

      if (prepared.generation === runtime.generation)
        startGuestLease(runtime, set, get, prepared)
    },
    abortPreparedGuestSession: async (prepared) => {
      if (prepared.generation !== runtime.generation) return

      cleanupSession(runtime, set, get, {
        generation: prepared.generation,
        remote: false,
        error: '共享简历加载或连接失败',
      })

      await releaseGuestMembership(
        prepared.sessionId,
        prepared.resumeId,
        prepared.authorization.commentAccess.memberLeaseId,
      )
    },
    refreshCommentAccess: async () => {
      const state = get()
      const generation = runtime.generation

      if (state.role !== 'guest' || !state.sessionId || !state.resumeId) {
        throw new Error('当前不处于协作者评论会话')
      }
      if (!state.commentAccess?.memberLeaseId) {
        throw new Error('协作者评论权限缺失，请重新加载邀请')
      }

      const commentAccess = await renewCollaborationCommentSession({
        sessionId: state.sessionId,
        resumeId: state.resumeId,
        memberLeaseId: state.commentAccess.memberLeaseId,
      })

      if (generation !== runtime.generation) {
        throw new Error('协作会话已切换')
      }

      set({ commentAccess })

      return commentAccess
    },
  }
}
