import { isCommentError } from '../contracts/errors'
import type {
  CommentClient,
  CommentDocumentSyncInput,
} from '../contracts/session'

export function bindOwnerDocumentSync(
  createOwner: (resumeId: string) => Pick<CommentClient, 'syncWorkingDocument'>,
) {
  return async (resumeId: string, input: CommentDocumentSyncInput) => {
    const owner = createOwner(resumeId)

    try {
      await owner.syncWorkingDocument(input)
    } catch (error) {
      // 分享发布会重新读取版本。只有修订冲突可以通过这次读取恢复。
      if (!isCommentError(error) || error.code !== 'stale_document') throw error
    }
  }
}
