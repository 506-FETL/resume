export type {
  CommentAnchorDocumentBlock,
  CommentAnchorDocumentNode,
  CommentAnchorDocument,
  CommentAnchorDocumentResult,
  ResumeCommentAnchor,
  ResumeCommentRelocationResult,
} from './resume-comment-core/types.ts'

export {
  stableStringify,
  createLegacyResumeEntryId,
} from './resume-comment-core/anchors/identity.ts'

export { sha256Hex } from './resume-comment-core/anchors/hash.ts'

export {
  normalizeCommentText,
  splitCommentGraphemes,
  countCommentGraphemes,
} from './resume-comment-core/projection/text.ts'

export {
  normalizeCommentRichTextBlock,
  projectCommentRichTextBlocks,
} from './resume-comment-core/projection/rich-text.ts'

export { buildCommentAnchorDocument } from './resume-comment-core/projection/document.ts'

export { relocateResumeCommentAnchor } from './resume-comment-core/anchors/relocation.ts'
