export type {
  LegacyResumeEntryIdInput,
  CommentAnchorDocumentBlock,
  CommentAnchorDocumentNode,
  CommentAnchorDocument,
  CommentAnchorDocumentResult,
  ResumeCommentAnchor,
  ResumeCommentRelocationResult,
  CommentProjectedBlock,
} from './types.ts'

export {
  stableStringify,
  createLegacyResumeEntryId,
} from './anchors/identity.ts'

export { sha256Hex } from './anchors/hash.ts'

export {
  normalizeCommentText,
  splitCommentGraphemes,
  countCommentGraphemes,
} from './projection/text.ts'

export {
  normalizeCommentRichTextBlock,
  projectCommentRichTextBlocks,
} from './projection/rich-text.ts'

export { buildCommentAnchorDocument } from './projection/document.ts'

export { relocateResumeCommentAnchor } from './anchors/relocation.ts'
