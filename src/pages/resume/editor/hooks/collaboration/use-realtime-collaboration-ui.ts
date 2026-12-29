import type {
  CollaborationUIChannel,
  RemoteUserUIState,
  UIAction,
  UIActionBroadcastPayload,
} from '@/modules/collaboration/contracts/ui'
import type { ORDERType } from '@/modules/resume/contracts/fields'
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { useThrottledCallback } from '@/hooks/timing/use-throttled-callback'
import {
  createRealtimeUserId,
  openCollaborationChannel,
} from '@/modules/collaboration/adapters/connections'
import {
  mergeRemoteUIState,
  removeRemoteUIUser,
} from '@/modules/collaboration/domain/ui-state'

interface UseRealtimeCollaborationUIOptions {
  roomName: string
  userName: string
  color: string
  actionBroadcastEnabled: boolean
  drawerOpen: boolean
  activeTabId: ORDERType
  onRemoteAction: (payload: UIActionBroadcastPayload) => void
  throttleMs?: number
}

interface UseRealtimeCollaborationUIResult {
  broadcastUIAction: (action: UIAction) => void
  remoteUsers: RemoteUserUIState[]
}

export function useRealtimeCollaborationUI({
  roomName,
  userName,
  color,
  actionBroadcastEnabled,
  drawerOpen,
  activeTabId,
  onRemoteAction,
  throttleMs = 100,
}: UseRealtimeCollaborationUIOptions): UseRealtimeCollaborationUIResult {
  const [connectionId] = useState(createRealtimeUserId)

  const [remoteUsersById, setRemoteUsersById] = useState<
    Record<number, RemoteUserUIState>
  >({})

  const channelRef = useRef<CollaborationUIChannel | null>(null)
  const drawerOpenRef = useRef(drawerOpen)
  const activeTabIdRef = useRef(activeTabId)
  const handleRemoteAction = useEffectEvent(onRemoteAction)

  useEffect(() => {
    drawerOpenRef.current = drawerOpen
    activeTabIdRef.current = activeTabId
  }, [drawerOpen, activeTabId])

  const broadcastState = useCallback(() => {
    channelRef.current?.sendState({
      drawerOpen: drawerOpenRef.current,
      activeTabId: activeTabIdRef.current,
    })
  }, [])

  const throttledBroadcastState = useThrottledCallback(
    broadcastState,
    throttleMs,
    [broadcastState],
  )

  useEffect(() => {
    throttledBroadcastState()
  }, [drawerOpen, activeTabId, throttledBroadcastState])

  const broadcastUIAction = useCallback(
    (action: UIAction) => {
      if (actionBroadcastEnabled) channelRef.current?.sendAction(action)
    },
    [actionBroadcastEnabled],
  )

  useEffect(() => {
    const channel = openCollaborationChannel({
      roomName,
      identity: { userId: connectionId, userName, color },
      broadcastState,
      onDisconnect: () => setRemoteUsersById({}),
      onRemoteUserLeave: (userId) => {
        setRemoteUsersById((current) => removeRemoteUIUser(current, userId))
      },
      onRemoteState: (payload) => {
        setRemoteUsersById((current) => mergeRemoteUIState(current, payload))
      },
      onRemoteAction: handleRemoteAction,
    })

    channelRef.current = channel

    return () => {
      channel.close()
      channelRef.current = null
      setRemoteUsersById({})
    }
  }, [roomName, connectionId, userName, color, broadcastState])

  return {
    broadcastUIAction,
    remoteUsers: Object.values(remoteUsersById),
  }
}
