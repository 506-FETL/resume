import type { AdminClient, ResolvedAccess } from '../types.ts'
import {
  syncProjection,
  type WorkingDocument,
} from '../../shared/review/sync-projection.ts'
import {
  CommentApiError,
  readRequiredString,
  readNonNegativeInteger,
} from '../../shared/review/resume-comment-schema.ts'
import { confirmedWorkingProjection } from './working-projection.ts'

export async function syncCommentDocument({
  admin,
  body,
  access,
  working,
  success,
}: {
  admin: AdminClient
  body: Record<string, unknown>
  access: ResolvedAccess
  working?: WorkingDocument
  success: (data: unknown, eventSeq: number) => Response
}): Promise<Response> {
  if (!working || access.kind !== 'owner') {
    throw new CommentApiError(
      'unauthorized',
      '只有简历所有者可以同步评论文档',
      403,
    )
  }

  const documentHash = readRequiredString(body, 'documentHash', 64)

  const projectionReferenceDate = readRequiredString(
    body,
    'projectionReferenceDate',
    10,
  )

  const expectedDocumentRevision = readNonNegativeInteger(
    body,
    'expectedDocumentRevision',
  )

  if (expectedDocumentRevision !== access.scope.document_revision)
    throw new CommentApiError(
      'stale_document',
      '简历内容已变化，请刷新后再同步评论。',
      409,
    )

  const document = confirmedWorkingProjection(
    working.snapshot,
    access.scope.projection_reference_date,
    projectionReferenceDate,
    documentHash,
  )

  const { data, error } = await syncProjection(admin, access.scope, working, {
    document,
    documentHash,
  })

  if (error) throw error

  return success(data, data.eventSeq)
}
