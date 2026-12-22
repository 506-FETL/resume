import { ResumeCommentContext } from './comment-context'
import type { ReactNode } from 'react'
import type { CommentAccessContext } from '@/modules/review/adapters/api/client.ts'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { attachStoredAnonymousCommentIdentity } from '@/modules/review/adapters/api/anonymous-identity.ts'
import { ResumeCommentClient } from '@/modules/review/adapters/api/client.ts'
import { useCommentRealtime } from './hooks/use-comment-realtime.ts'
import { createResumeCommentStore } from '@/modules/review/ui/store/create-store.ts'

export interface ResumeCommentProviderProps {
  access: CommentAccessContext
  children: ReactNode
  enabled?: boolean
  refreshAccess?: () => Promise<CommentAccessContext>
  onAccessInvalidated?: (reason: 'stale_release' | 'share_unavailable') => void
  beforeWrite?: () => Promise<void>
  panelHeaderContent?: ReactNode
}

function attachVersionAnonymousCredential(
  client: ResumeCommentClient,
  access: CommentAccessContext,
) {
  if (access.kind === 'share')
    attachStoredAnonymousCommentIdentity(client, access.versionId)
}

function getAccessIdentityKey(access: CommentAccessContext) {
  if (access.kind === 'owner') {
    return `owner:${
      'scopeId' in access
        ? `scope:${access.scopeId}`
        : 'versionId' in access
          ? `version:${access.versionId}`
          : `resume:${access.resumeId}`
    }`
  }
  if (access.kind === 'collaborator')
    return `collaborator:${access.sessionId}:${access.resumeId}:${access.userId}`

  // 15 分钟访问令牌只是同一发布批次的凭据轮换，不能被当成 scope 切换，
  // 否则每次心跳刷新都会清空本地草稿和当前线程。
  return `share-version:${access.versionId}`
}

export function ResumeCommentProvider({
  access,
  children,
  enabled = true,
  refreshAccess,
  onAccessInvalidated,
  beforeWrite,
  panelHeaderContent,
}: ResumeCommentProviderProps) {
  const [store] = useState(createResumeCommentStore)

  const [client] = useState(() => {
    const value = new ResumeCommentClient(access)

    attachVersionAnonymousCredential(value, access)

    return value
  })

  const accessIdentityKey = getAccessIdentityKey(access)
  const previousAccessIdentityKeyRef = useRef(accessIdentityKey)

  useEffect(() => {
    if (previousAccessIdentityKeyRef.current !== accessIdentityKey) {
      store.getState().beginScopeSwitch()
      previousAccessIdentityKeyRef.current = accessIdentityKey
    }

    client.setAccessContext(access)
    attachVersionAnonymousCredential(client, access)
  }, [access, accessIdentityKey, client, store])

  const handleAccessInvalidated = useCallback(
    (reason: 'stale_release' | 'share_unavailable') => {
      store.getState().setAccessState('unavailable', reason)

      if (reason === 'stale_release')
        store.getState().preserveDraftsForNextScope()

      onAccessInvalidated?.(reason)
    },
    [onAccessInvalidated, store],
  )

  useCommentRealtime({
    accessIdentityKey,
    client,
    store,
    enabled,
    refreshAccess,
    onAccessInvalidated: handleAccessInvalidated,
  })

  const value = useMemo(
    () => ({
      beforeWrite,
      client,
      invalidateAccess: handleAccessInvalidated,
      panelHeaderContent,
      store,
    }),
    [beforeWrite, client, handleAccessInvalidated, panelHeaderContent, store],
  )

  return <ResumeCommentContext value={value}>{children}</ResumeCommentContext>
}
