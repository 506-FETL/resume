import type { RefObject } from 'react'
import type { UIAction } from '@/modules/collaboration/contracts/ui'
import type { ORDERType } from '@/modules/resume/contracts/fields'
import { useEffect, useRef } from 'react'

interface UseTabDrawerBroadcastOptions {
  drawerOpen: boolean
  activeTabId: ORDERType
  isApplyingRemote: RefObject<boolean>
  broadcastUIAction: (action: UIAction) => void
}

export function useTabDrawerBroadcast({
  drawerOpen,
  activeTabId,
  isApplyingRemote,
  broadcastUIAction,
}: UseTabDrawerBroadcastOptions) {
  const previousDrawerOpenRef = useRef(drawerOpen)

  useEffect(() => {
    if (previousDrawerOpenRef.current !== drawerOpen) {
      previousDrawerOpenRef.current = drawerOpen

      if (!isApplyingRemote.current)
        broadcastUIAction({ kind: 'drawer-toggle', open: drawerOpen })
    }
  }, [drawerOpen, broadcastUIAction, isApplyingRemote])

  const previousActiveTabRef = useRef(activeTabId)

  useEffect(() => {
    if (previousActiveTabRef.current !== activeTabId) {
      previousActiveTabRef.current = activeTabId

      if (!isApplyingRemote.current)
        broadcastUIAction({ kind: 'tab-switch', tabId: activeTabId })
    }
  }, [activeTabId, broadcastUIAction, isApplyingRemote])
}
