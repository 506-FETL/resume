import type { connectDocumentSession } from '@/modules/collaboration/adapters/session/service'
import type { SessionRuntime } from './types'

export async function loadRichTextCollabStore() {
  try {
    return (
      await import('@/modules/collaboration/adapters/richtext/binding/store')
    ).default
  } catch (error) {
    throw new Error('协作编辑组件加载失败，请重试', { cause: error })
  }
}

export const startRichTextSession = (
  runtime: SessionRuntime,
  result: Awaited<ReturnType<typeof connectDocumentSession>>,
  seed: boolean,
) => {
  runtime.richTextStore!.getState().start({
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
  })
}
