import type { ViewState } from './types'
import type { ShareViewResult } from '@/modules/share/contracts/share.types'
import { readShareCommentAccess } from './hooks/use-share-comment-access'

export function applyShareResult(
  previous: ViewState,
  result: ShareViewResult,
): ViewState {
  if (result.unavailable) return { phase: 'unavailable' }
  if (result.needPassword)
    return {
      phase: 'password',
      wrong: Boolean(result.wrongPassword),
      rateLimited: Boolean(result.rateLimited),
    }

  const sameContent =
    previous.phase === 'ready' &&
    (result.notModified ||
      (Boolean(result.contentRevision) &&
        result.contentRevision === previous.contentRevision))

  const snapshot = sameContent ? previous.snapshot : result.snapshot

  const templateDefinition = sameContent
    ? previous.templateDefinition
    : result.templateDefinition

  if (!snapshot || !templateDefinition) return { phase: 'unavailable' }

  return {
    phase: 'ready',
    snapshot,
    templateDefinition,
    sourceKind:
      result.sourceKind === 'current' && result.contentRevision
        ? 'current'
        : 'history',
    contentRevision: result.contentRevision,
    readAccessToken: result.readAccessToken,
    displayName:
      result.notModified && sameContent
        ? previous.displayName
        : (result.displayName ?? null),
    shareId: result.shareId ?? '',
    releaseId: result.releaseId ?? '',
    releaseNo: result.releaseNo ?? null,
    versionId: result.versionId ?? 0,
    documentRevision: result.documentRevision ?? 0,
    projectionReferenceDate: result.projectionReferenceDate,
    commentAccess: readShareCommentAccess(result),
  }
}
