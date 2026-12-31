import { toast } from 'sonner'
import { CollaborationOperationError } from '@/modules/collaboration/contracts/errors'
import {
  connectDocumentSession,
  createCollaborationSessionId,
  joinCollaborationCommentSession,
  registerCollaborationCommentSession,
} from '@/modules/collaboration/adapters/connections'
import { createConnectedSessionState } from '@/modules/collaboration/domain/session'
import type {
  CollaborationDocumentBootstrap,
  CollaborationSessionSetState,
  CollaborationSessionStore,
  JoinShareParams,
} from '@/modules/collaboration/contracts/session'
import { getErrorMessage } from '@/utils/error'
import { cleanupSession, setPhase } from './lifecycle/lifecycle'
import { releaseSession } from './lifecycle/stop-action'
import { loadRichTextCollabStore, startRichTextSession } from './rich-text'
import type { SessionRuntime } from './types'

export function createSessionActions(
  runtime: SessionRuntime,
  set: CollaborationSessionSetState,
  get: () => CollaborationSessionStore,
): Pick<
  CollaborationSessionStore,
  'startSharing' | 'resumeHosting' | 'joinSession'
> {
  async function connect(
    params: JoinShareParams,
    mode:
      | 'start'
      | 'resume'
      | ((snapshot: CollaborationDocumentBootstrap) => Promise<void>),
  ) {
    const role = typeof mode === 'function' ? 'guest' : 'host'
    const generation = ++runtime.generation
    const { sessionId, resumeId } = params
    const isCurrentSession = () => generation === runtime.generation

    const assertCurrent = () => {
      if (!isCurrentSession() || get().phase === 'error')
        throw new CollaborationOperationError('协作会话已切换', {
          code: 'session_changed',
        })
    }

    setPhase(set, 'connecting', {
      role,
      sessionId,
      resumeId,
      commentAccess: null,
      error: null,
      shareEndedByRemote: false,
    })

    let registered = false

    try {
      let expiresAt: string
      let docManager = runtime.readDocument().docManager

      if (typeof mode === 'function') {
        const memberLeaseId = crypto.randomUUID()

        const { commentAccess, bootstrap } =
          await joinCollaborationCommentSession({
            sessionId,
            resumeId,
            memberLeaseId,
          })

        if (!isCurrentSession())
          releaseSession(sessionId, resumeId, memberLeaseId)

        assertCurrent()
        set({ commentAccess })
        expiresAt = commentAccess.expiresAt

        if (commentAccess.role === 'viewer')
          throw new Error('当前邀请仅允许查看，请使用只读分享链接')

        await mode(bootstrap)
        assertCurrent()
        docManager = runtime.readDocument().docManager

        if (!docManager?.getHandle() || docManager.canPersist())
          throw new CollaborationOperationError(
            '共享简历尚未通过鉴权快照完成加载',
            { code: 'collaboration_document_not_hydrated' },
          )
      } else {
        if (!docManager?.getHandle())
          throw new Error('文档尚未初始化，无法开启协作')
        if (!docManager.canPersist())
          throw new Error('共享文档不能恢复为协作发起者')
      }

      const rich = await loadRichTextCollabStore()

      assertCurrent()
      runtime.richTextStore = rich

      if (typeof mode !== 'function') {
        if (mode === 'start') {
          await runtime.readDocument().syncToSupabase()
          assertCurrent()

          const document = runtime.readDocument()

          if (
            document.docManager !== docManager ||
            document.currentResumeId !== resumeId
          )
            throw new CollaborationOperationError('协作简历已切换', {
              code: 'session_changed',
            })
          if (document.syncError)
            throw new Error(`共享前保存简历失败：${document.syncError}`)
        }

        const registration = await registerCollaborationCommentSession({
          sessionId,
          resumeId,
        })

        registered = true
        assertCurrent()
        expiresAt = registration.expiresAt
      }

      const remaining = Date.parse(expiresAt!) - Date.now()

      if (!(remaining > 0)) throw new Error('协作邀请已过期')

      runtime.expiryTimer = setTimeout(() => {
        cleanupSession(runtime, set, get, {
          generation,
          remote: role === 'guest',
          error: role === 'host' ? '协作已到期，请重新开启' : undefined,
        })
      }, remaining)

      const result = await connectDocumentSession({
        ...params,
        role,
        getState: get,
        setState: set,
        getDocumentManager: () => docManager,
        isCurrentSession,
      })

      try {
        assertCurrent()

        await startRichTextSession(runtime, result, mode === 'start', () =>
          get().stopSharing({ silent: true, bestEffort: true }),
        )

        assertCurrent()
      } catch (error) {
        docManager.disableCollaboration(result.callbacks)

        throw error
      }

      set(createConnectedSessionState(result))
    } catch (error) {
      // 恢复失败不能替仍在线的同伴关闭原会话。
      if (registered && mode === 'start') releaseSession(sessionId, resumeId)

      const member = get().commentAccess

      if (isCurrentSession() && member)
        releaseSession(sessionId, resumeId, member.memberLeaseId)

      cleanupSession(runtime, set, get, {
        generation,
        remote: false,
        error: getErrorMessage(error, '建立协作会话失败'),
      })

      if (role === 'host')
        toast.error(getErrorMessage(error, '建立协作会话失败'))

      throw error
    }
  }

  return {
    async startSharing(params) {
      if (get().isConnecting) return
      if (get().sessionId) await get().stopSharing({ silent: true })

      await connect(
        { ...params, sessionId: createCollaborationSessionId() },
        'start',
      )

      toast.success('已开启实时协作', {
        description: '现在可以将链接分享给他人了',
      })
    },
    async resumeHosting(params) {
      if (get().isConnecting && !get().commentAccess) return
      if (get().commentAccess) await get().stopSharing({ silent: true })

      await connect(params, 'resume')
      toast.success('已恢复实时协作', { description: '协作者可以继续编辑' })
    },
    async joinSession(params, hydrate) {
      if (get().sessionId)
        await get().stopSharing({ silent: true, bestEffort: true })

      await connect(params, hydrate)
    },
  }
}
