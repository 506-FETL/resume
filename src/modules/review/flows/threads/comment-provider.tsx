import { ResumeCommentContext } from './comment-actions-provider'
import type { ReactNode } from 'react'
import type { CommentAccessContext } from '@/modules/review/contracts/protocol'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createCommentSession } from '@/modules/review/adapters/comments-service'
import {
  getAccessIdentityKey,
  isReadOnlyAccess,
} from '@/modules/review/domain/access'
import { useCommentRealtime } from './hooks/use-comment-realtime'
import { createResumeCommentStore } from '@/modules/review/ui/store/create-store'

export interface ResumeCommentProviderProps {
  access: CommentAccessContext
  children: ReactNode
  enabled?: boolean
  documentRevision?: number
  refreshAccess?: () => Promise<CommentAccessContext>
  onAccessInvalidated?: (reason: 'stale_release' | 'share_unavailable') => void
  beforeWrite?: () => Promise<void>
  panelHeaderContent?: ReactNode
}

export function ResumeCommentProvider({
  access,
  children,
  enabled = true,
  documentRevision,
  refreshAccess,
  onAccessInvalidated,
  beforeWrite,
  panelHeaderContent,
}: ResumeCommentProviderProps) {
  const [store] = useState(createResumeCommentStore)

  const [{ client, updateAccess, prepareActor, createUpdates }] = useState(() =>
    createCommentSession(access, refreshAccess),
  )

  // 分享正文修订时重新加载可见评论和选区哈希，单独轮换令牌不影响正在输入的内容。
  const accessIdentityKey = `${getAccessIdentityKey(access)}:${documentRevision ?? ''}`
  const previousAccessIdentityKeyRef = useRef(accessIdentityKey)

  useEffect(() => {
    if (previousAccessIdentityKeyRef.current !== accessIdentityKey) {
      const previous = store.getState()

      previous.beginScopeSwitch()

      if (access.kind === 'share' && previous.selection)
        previous.setContentNotice(
          '简历内容已更新，请重新选择文字后发送。已输入的评论草稿仍然保留。',
        )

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

  const refreshThreads = useCommentRealtime({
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
      refreshThreads,
      invalidateAccess: handleAccessInvalidated,
      panelHeaderContent,
      store,
    }),
    [
      beforeWrite,
      client,
      prepareActor,
      refreshThreads,
      handleAccessInvalidated,
      panelHeaderContent,
      store,
    ],
  )

  return <ResumeCommentContext value={value}>{children}</ResumeCommentContext>
}
