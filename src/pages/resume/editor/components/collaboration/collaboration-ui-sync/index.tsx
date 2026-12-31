import type { RefObject } from 'react'
import type { CollaborationIdentity } from '@/modules/collaboration/contracts/session'
import type { UIAction } from '@/modules/collaboration/contracts/ui'
import type { ORDERType } from '@/modules/resume/contracts/fields'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useRealtimeCollaborationUI } from '@/pages/resume/editor/hooks/collaboration/use-realtime-collaboration-ui'
import { useRemoteCollaborationAction } from '@/pages/resume/editor/hooks/collaboration/use-remote-collaboration-action'
import { useScrollSync } from '@/pages/resume/editor/hooks/collaboration/use-scroll-sync'
import { useSectionToggleBroadcast } from '@/pages/resume/editor/hooks/collaboration/use-section-toggle-broadcast'
import { useTabDrawerBroadcast } from '@/pages/resume/editor/hooks/collaboration/use-tab-drawer-broadcast'
import { FollowModeToggle } from './follow-mode-toggle'
import { OnlineCollaborators } from './online-collaborators'

interface CollaborationUISyncProps {
  room: import('@/modules/collaboration/contracts/ui').CollaborationRoom
  identity: CollaborationIdentity
  drawerOpen: boolean
  setDrawerOpen: (open: boolean) => void
  activeTabId: ORDERType
  updateActiveTabId: (id: ORDERType) => void
  scrollContainerRef: RefObject<HTMLDivElement | null>
}

export function CollaborationUISync({
  room,
  identity,
  drawerOpen,
  setDrawerOpen,
  activeTabId,
  updateActiveTabId,
  scrollContainerRef,
}: CollaborationUISyncProps) {
  const [followMode, setFollowMode] = useState(true)
  const isApplyingRemoteRef = useRef(false)
  const broadcastUIActionRef = useRef<(action: UIAction) => void>(() => {})

  const stableBroadcastUIAction = useCallback((action: UIAction) => {
    broadcastUIActionRef.current(action)
  }, [])

  const animateRemoteScrollTo = useScrollSync({
    scrollContainerRef,
    isApplyingRemote: isApplyingRemoteRef,
    followMode,
    broadcastUIAction: stableBroadcastUIAction,
  })

  const handleRemoteAction = useRemoteCollaborationAction({
    followMode,
    isApplyingRemote: isApplyingRemoteRef,
    setDrawerOpen,
    updateActiveTabId,
    animateRemoteScrollTo,
  })

  const { broadcastUIAction, remoteUsers } = useRealtimeCollaborationUI({
    room,
    userName: identity.userName,
    color: identity.color,
    actionBroadcastEnabled: followMode,
    drawerOpen,
    activeTabId,
    onRemoteAction: handleRemoteAction,
  })

  useEffect(() => {
    broadcastUIActionRef.current = broadcastUIAction
  }, [broadcastUIAction])

  useTabDrawerBroadcast({
    drawerOpen,
    activeTabId,
    isApplyingRemote: isApplyingRemoteRef,
    broadcastUIAction,
  })

  useSectionToggleBroadcast({
    isApplyingRemote: isApplyingRemoteRef,
    broadcastUIAction,
  })

  const toggleFollowMode = useCallback(() => {
    setFollowMode(!followMode)

    toast.info(followMode ? '已关闭跟随模式' : '已开启跟随模式', {
      description: followMode
        ? '各自浏览，界面操作互不同步'
        : '界面将跟随协作者的操作',
      duration: 2000,
    })
  }, [followMode])

  return (
    <div className='flex items-center gap-2'>
      <FollowModeToggle enabled={followMode} onToggle={toggleFollowMode} />
      <OnlineCollaborators users={remoteUsers} />
    </div>
  )
}
