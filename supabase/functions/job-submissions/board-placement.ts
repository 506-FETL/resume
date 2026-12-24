import { UUID } from './constants.ts'

export function validBoardPlacement(
  input: unknown,
  jobId: string,
  revision: unknown,
) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false

  const {
    source,
    expectedRank,
    expectedUpdatedAt,
    expectedWorkflowRevision,
    beforeId,
    afterId,
  } = input as Record<string, unknown>

  return (
    source === 'saved' &&
    expectedWorkflowRevision === revision &&
    typeof expectedRank === 'string' &&
    /^[1-9]\d{15}(\.\d+)?$/.test(expectedRank) &&
    (expectedUpdatedAt == null ||
      (typeof expectedUpdatedAt === 'string' &&
        Number.isFinite(Date.parse(expectedUpdatedAt)))) &&
    [beforeId, afterId].every(
      (id) =>
        id === null ||
        (typeof id === 'string' &&
          UUID.test(id) &&
          id.toLowerCase() !== jobId.toLowerCase()),
    ) &&
    (beforeId === null ||
      String(beforeId).toLowerCase() !== String(afterId).toLowerCase())
  )
}
