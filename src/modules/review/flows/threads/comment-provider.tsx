import { ResumeCommentContext } from './comment-context'
import type { ReactNode } from 'react'
import type { CommentAccessContext } from '@/modules/review/contracts/protocol'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createCommentSession } from '@/modules/review/adapters/comments-service'
import {
  getAccessIdentityKey,
  isReadOnlyAccess,
} from '@/modules/review/domain/access'
import { useCommentRealtime } from './hooks/use-comment-realtime'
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

  const [{ client, updateAccess, prepareActor, createUpdates }] = useState(() =>
    createCommentSession(access),
  )

  const accessIdentityKey = getAccessIdentityKey(access)
  const previousAccessIdentityKeyRef = useRef(accessIdentityKey)

  useEffect(() => {
    if (previousAccessIdentityKeyRef.current !== accessIdentityKey) {
      store.getState().beginScopeSwitch()
      previousAccessIdentityKeyRef.current = accessIdentityKey
    }

    const previous = client.getAccessContext()

    updateAccess(access)

    // 权限变化不切换版本，保留草稿并立即同步可写状态。
    if (
      isReadOnlyAccess(previous) !== isReadOnlyAccess(access) &&
      store.getState().accessState !== 'unavailable'
    ) {
      store
        .getState()
        .setAccessState(isReadOnlyAccess(access) ? 'read_only' : 'active')
    }
  }, [access, accessIdentityKey, client, updateAccess, store])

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
    createUpdates,
    store,
    enabled,
    refreshAccess,
    onAccessInvalidated: handleAccessInvalidated,
  })

  const value = useMemo(
    () => ({
      beforeWrite,
      client,
      prepareActor,
      invalidateAccess: handleAccessInvalidated,
      panelHeaderContent,
      store,
    }),
    [
      beforeWrite,
      client,
      prepareActor,
      handleAccessInvalidated,
      panelHeaderContent,
      store,
    ],
  )

  return <ResumeCommentContext value={value}>{children}</ResumeCommentContext>
}
