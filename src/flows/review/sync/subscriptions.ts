import {
  subscribeToWorkingDocument,
  waitForWorkingDocumentSync,
  type WorkingDocumentSyncListener,
} from '@/modules/resume/application/working-document-sync'

export function registerWorkingDocumentSync(
  resumeId: string,
  listener: WorkingDocumentSyncListener,
) {
  return subscribeToWorkingDocument(resumeId, async (snapshot) => {
    try {
      await listener(snapshot)
    } catch (error) {
      throw error instanceof Error ? error : new Error('评论文档同步失败')
    }
  })
}

export async function assertWorkingDocumentCommentsReady(resumeId: string) {
  if (!(await waitForWorkingDocumentSync(resumeId)))
    throw new Error('评论文档尚未初始化，请稍后重试')
}
