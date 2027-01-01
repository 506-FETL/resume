import { registerRichTextSession } from '@/modules/resume/application/document/rich-text-session'
import type { CollaborationActivationResult } from '@/modules/collaboration/contracts/session'
import type { SessionRuntime } from './types'

export async function loadRichTextCollabStore() {
  try {
    return (await import('@/modules/collaboration/store/editor-session'))
      .default
  } catch (error) {
    throw new Error('协作编辑组件加载失败，请重试', { cause: error })
  }
}

export const stopRichTextSession = (runtime: SessionRuntime) => {
  runtime.unregisterRichTextExternalHook?.()
  runtime.unregisterRichTextExternalHook = null
  runtime.richTextStore?.getState().stop()
}

export const startRichTextSession = (
  runtime: SessionRuntime,
  result: CollaborationActivationResult,
  seed: boolean,
  stopSharing: () => Promise<void>,
) => {
  runtime.unregisterRichTextExternalHook?.()
  runtime.unregisterRichTextExternalHook = null

  const store = runtime.richTextStore!
  const register = runtime.readDocument().registerExternalRichTextHook

  const unregister = register?.(
    (resumeId, sectionKey, prevSection, nextSection) => {
      if (!resumeId) {
        return
      }

      store
        .getState()
        .syncExternalSection(resumeId, sectionKey, prevSection, nextSection)
    },
  )

  const discard = () => {
    store.getState().stop({ skipFlush: true })
    runtime.unregisterRichTextExternalHook?.()
    runtime.unregisterRichTextExternalHook = null
  }

  const release = registerRichTextSession({
    resumeId: result.resumeId,
    flush: () => store.getState().flushMirror?.(),
    disconnect: () => stopRichTextSession(runtime),
    async end(restore) {
      if (!restore) {
        store.getState().flushMirror?.()

        const doc = runtime.readDocument()

        if (
          doc.currentResumeId === result.resumeId &&
          doc.docManager?.canPersist()
        ) {
          await doc.syncToSupabase()

          if (runtime.readDocument().syncError)
            throw new Error('当前编辑尚未保存，请检查网络后重试')
        }
      }
      if (runtime.unregisterRichTextExternalHook !== cleanup) return

      discard()
      await stopSharing()
    },
  })

  const cleanup = () => {
    unregister?.()
    release()
  }

  runtime.unregisterRichTextExternalHook = cleanup

  return store.getState().start({
    inbox: result.inbox,
    resumeId: result.resumeId,
    sessionId: result.sessionId,
    role: result.role,
    userName: result.self.userName,
    color: result.self.color,
    userId: result.self.userId,
    seed,
    readSeed: () => {
      const current = runtime.readDocument()

      return current.currentResumeId === result.resumeId
        ? current.getResumeFormData()
        : undefined
    },
    onHostMirror: (updates) => {
      const current = runtime.readDocument()

      if (current.currentResumeId === result.resumeId) {
        current.applyRichTextMirror?.(updates)
      }
    },
  })
}
