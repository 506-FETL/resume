import { resumeReferenceDate } from '@/modules/resume/contracts/history'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import { isCommentError } from '../contracts/errors'
import {
  commentScopeSnapshot,
  type CommentDocumentSyncResult,
  type CommentScopeSnapshot,
} from '../contracts/protocol'
import type {
  CommentClient,
  CommentDocumentSyncInput,
} from '../contracts/session'
import type { CommentScopeSummary } from '../contracts/threads'
import { buildCommentAnchorDocument } from '../domain/anchors/document'

type DocumentWriter = Pick<CommentClient, 'syncWorkingDocument'>

async function syncAtRevision(
  client: DocumentWriter,
  input: CommentDocumentSyncInput,
) {
  try {
    return await client.syncWorkingDocument(input)
  } catch (error) {
    if (isCommentError(error) && error.code === 'stale_document') return null

    throw error
  }
}

export function bindOwnerDocumentSync(
  createOwner: (resumeId: string) => DocumentWriter,
) {
  return async (resumeId: string, input: CommentDocumentSyncInput) => {
    // 分享发布会自行重读版本，只有修订冲突可以交给这次读取恢复。
    await syncAtRevision(createOwner(resumeId), input)
  }
}

interface EditorSyncPorts {
  resumeId: string
  client: DocumentWriter &
    Pick<CommentClient, 'getAccessContext' | 'bootstrapScope'>
  cancelled(): boolean
  now(): Date
  currentScope(): CommentScopeSummary | null
  replaceScope(input: CommentScopeSnapshot & { eventSeq: number }): void
  applyDocumentSync(
    input: CommentDocumentSyncResult & { eventSeq: number },
  ): void
}

export function bindEditorDocumentSync(ports: EditorSyncPorts) {
  const { client, resumeId } = ports

  function current() {
    if (ports.cancelled()) return false

    const access = client.getAccessContext()

    return (
      access.kind === 'owner' &&
      'resumeId' in access &&
      access.resumeId === resumeId
    )
  }

  async function refreshScope() {
    const { data, eventSeq } = await client.bootstrapScope()

    if (!current()) return null

    ports.replaceScope({ ...commentScopeSnapshot(data), eventSeq })

    return data.scope
  }

  return async (snapshot: PersistedResumeSnapshot) => {
    if (!current()) return

    const scope = ports.currentScope() ?? (await refreshScope())

    if (!scope || !current()) return

    const projectionReferenceDate =
      scope.projectionReferenceDate ?? resumeReferenceDate(ports.now())

    const { document, documentHash } = buildCommentAnchorDocument(
      snapshot,
      projectionReferenceDate,
    )

    if (scope.documentHash === documentHash) return

    const input = {
      anchorDocument: document,
      documentHash,
      projectionReferenceDate,
      expectedDocumentRevision: scope.documentRevision,
    }

    try {
      let response = await syncAtRevision(client, input)

      if (!current()) return

      if (!response) {
        const latest = await refreshScope()

        if (!latest || !current() || latest.documentHash === documentHash)
          return

        // 同一保存结果只切换一次修订。再次冲突交给调用方，不能无限覆盖较新的文档。
        response = await client.syncWorkingDocument({
          ...input,
          expectedDocumentRevision: latest.documentRevision,
        })

        if (!current()) return
      }

      ports.applyDocumentSync({ ...response.data, eventSeq: response.eventSeq })
    } catch (error) {
      if (current()) throw error
    }
  }
}
