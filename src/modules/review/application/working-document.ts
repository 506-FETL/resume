import { resumeReferenceDate } from '@/modules/resume/contracts/history'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import { CommentError, isCommentError } from '../contracts/errors'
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
    const result = await syncAtRevision(createOwner(resumeId), input)

    return result?.data
  }
}

export interface EditorDocumentSyncResult extends CommentDocumentSyncResult {
  eventSeq: number
  nodeOrder: string[]
}

interface EditorSyncPorts {
  resumeId: string
  client: DocumentWriter &
    Pick<CommentClient, 'getAccessContext' | 'bootstrapScope'>
  cancelled(): boolean
  now(): Date
  currentScope(): CommentScopeSummary | null
  replaceScope(input: CommentScopeSnapshot & { eventSeq: number }): void
  applyDocumentSync(input: EditorDocumentSyncResult): void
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
      documentHash,
      projectionReferenceDate,
      expectedDocumentRevision: scope.documentRevision,
    }

    try {
      const response = await syncAtRevision(client, input)

      if (!current()) return

      if (!response) {
        const latest = await refreshScope()

        if (!latest || !current()) return

        // 重读只核实同一份投影。不能借用他人刚写入的修订提交旧锚点。
        if (latest.documentHash === documentHash) return

        throw new CommentError(
          'stale_document',
          '简历内容已变化，请刷新后再同步评论。',
        )
      }

      ports.applyDocumentSync({
        ...response.data,
        eventSeq: response.eventSeq,
        nodeOrder: document.nodes.map((node) => node.nodeKey),
      })
    } catch (error) {
      if (current()) throw error
    }
  }
}
