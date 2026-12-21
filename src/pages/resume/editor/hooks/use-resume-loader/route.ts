import type { AutomergeUrl } from '@automerge/automerge-repo'
import { use, useMemo } from 'react'

export type CollaborationRoute =
  | { kind: 'none' }
  | {
      kind: 'invite'
      resumeId: string
      sessionId: string
      documentUrl: string
      documentId: string
    }
  | { kind: 'host-recovery'; resumeId: string; sessionId: string }
  | { kind: 'invalid' }

export interface LoadedDocumentIdentity {
  resumeId: string
  source: 'owner' | 'collaboration'
  loadKey: string
}

function loadUrlParser() {
  return import('./document-url').then(
    ({ parseAutomergeUrl }) => parseAutomergeUrl,
  )
}

let parser: ReturnType<typeof loadUrlParser> | undefined

export function useCollaborationRoute(params: URLSearchParams) {
  // 只有协作邀请需要引擎校验地址。复用同一份模块请求，校验完成前不加载文档。
  const parseUrl = params.has('docUrl')
    ? use((parser ??= loadUrlParser()))
    : null

  return useMemo(
    () => parseCollaborationRoute(params, parseUrl),
    [params, parseUrl],
  )
}

function parseCollaborationRoute(
  params: URLSearchParams,
  parseAutomergeUrl: Awaited<ReturnType<typeof loadUrlParser>> | null,
): CollaborationRoute {
  const hasSessionId = params.has('collabSession')
  const hasDocumentUrl = params.has('docUrl')
  const resumeId = params.get('resumeId')
  const sessionId = params.get('collabSession')
  const documentUrl = params.get('docUrl')

  if (!hasSessionId && !hasDocumentUrl) return { kind: 'none' }
  if (resumeId && sessionId && hasSessionId && !hasDocumentUrl)
    return { kind: 'host-recovery', resumeId, sessionId }
  if (!resumeId || !sessionId || !documentUrl || !parseAutomergeUrl)
    return { kind: 'invalid' }

  try {
    const { documentId } = parseAutomergeUrl(documentUrl as AutomergeUrl)

    return {
      kind: 'invite',
      resumeId,
      sessionId,
      documentUrl,
      documentId,
    }
  } catch {
    return { kind: 'invalid' }
  }
}

export function getCollaborationLoadKey(
  route: CollaborationRoute,
  activeResumeId?: string,
) {
  if (route.kind === 'invalid') return 'collab:invalid'
  if (route.kind === 'invite')
    return `collab:${route.resumeId}:${route.sessionId}:${route.documentId}`

  return activeResumeId ? `resume:${activeResumeId}` : 'empty'
}
