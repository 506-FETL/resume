import { vi } from 'vitest'
import {
  presentBootstrap,
  presentMutation,
} from '../../../../../../supabase/functions/resume-comments/transport/presentation'
import type { CommentBootstrapResult } from '../../../contracts/protocol'

export const owner = { kind: 'owner', resumeId: 'resume' } as const

export const share = {
  kind: 'share',
  shareId: 'share',
  releaseId: 'release',
  versionId: 3,
  accessToken: 'test',
  commentsEnabled: true,
} as const

export const id = '18528fc3-5e38-4091-b8ae-c2893a4d6e59'

export const author = { id: 'me', full_name: '测试用户', avatar_url: 'data:,' }

export const anchor = {
  nodeKey: 'work',
  startGraphemeOffset: 0,
  endGraphemeOffset: 2,
  blockOrdinal: 0,
  exactQuote: '开发',
  prefix: '',
  suffix: '系统',
  nodeTextHash: '',
  createdAtContentHash: 'doc',
}

export const selection = {
  anchor,
  exactQuote: anchor.exactQuote,
  originalPageIndex: 0,
  clientRects: [
    { left: 30, top: 20, right: 70, bottom: 40, width: 40, height: 20 },
  ],
}

export const date = '2026-01-01T12:00:00Z'

export const comment = {
  id,
  thread_id: 'thread',
  body: '请补充背景',
  author_kind: 'user',
  author_user_id: 'me',
  created_at: date,
  updated_at: date,
}

export const thread = {
  id: 'thread',
  scope_id: 'scope',
  anchor,
  anchor_status: 'anchored',
  revision: 2,
  original_page_index: 0,
  last_activity_at: date,
  comments: [comment],
}

const scope = {
  id: 'scope',
  resume_id: 'resume',
  owner_user_id: 'me',
  version_id: 3,
  document_hash: 'doc',
  document_revision: 2,
  next_event_seq: 8,
  anchor_document: { nodes: [{ nodeKey: 'work' }, { nodeKey: 'projects' }] },
}

export const realtime = {
  topic: 'live',
  expiresAt: new Date(Date.now() + 900000).toISOString(),
}

export const raw = {
  scope,
  version: {
    id: 3,
    version_no: 1,
    milestone_name: '校招',
    document_revision: 2,
    content_hash: 'doc',
  },
  profiles: [author],
  threads: [thread],
  scopeRealtime: realtime,
  lastReadEventSeq: 1,
  threadReadStates: [
    { threadId: thread.id, lastReadEventSeq: 1, latestCommentEventSeq: 6 },
  ],
}

export const bootstrap = () => ({
  ...(presentBootstrap(raw, realtime) as CommentBootstrapResult),
  eventSeq: 8,
})

export function response(data: unknown, eventSeq = 9) {
  return Response.json(
    {
      ok: true,
      meta: { authMode: 'local_jwks', coldStart: false, repair: false },
      data:
        data && typeof data === 'object' && 'scope' in data
          ? presentBootstrap(data, (data as typeof raw).scopeRealtime)
          : presentMutation(data),
      eventSeq,
    },
    {
      headers: {
        'x-sb-edge-region': 'us-east-1',
        'server-timing': 'edge_total;dur=5',
      },
    },
  )
}

export function failure(code: string, message = code) {
  return Response.json(
    { ok: false, error: { code, message, retryAfterSeconds: 10 } },
    { status: 400 },
  )
}

export function network() {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockRejectedValue(new Error('缺少测试响应'))

  vi.stubGlobal('fetch', fetch)

  const body = (index = 0) =>
    JSON.parse(String(fetch.mock.calls[index][1]?.body))

  return { fetch, body }
}

export const createdThread = {
  ...thread,
  id: 'new',
  comments: [{ ...comment, thread_id: 'new' }],
}
