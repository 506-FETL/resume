import type { CollaborationActivationResult } from '@/modules/collaboration/contracts/session'
import type { SessionRuntime } from './types'

export async function loadRichTextCollabStore() {
  try {
    return (
      await import('@/modules/collaboration/adapters/richtext/editor-session')
    ).default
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
) => {
  runtime.unregisterRichTextExternalHook?.()
  runtime.unregisterRichTextExternalHook = null

  const store = runtime.richTextStore!
  const register = runtime.readDocument().registerExternalRichTextHook

  if (register) {
    runtime.unregisterRichTextExternalHook = register(
      (resumeId, sectionKey, prevSection, nextSection) => {
        if (!resumeId) {
          return
        }

        store
          .getState()
          .syncExternalSection(resumeId, sectionKey, prevSection, nextSection)
      },
    )
  }

  store.getState().start({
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
