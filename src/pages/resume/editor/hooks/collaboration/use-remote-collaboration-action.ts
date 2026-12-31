import type { RefObject } from 'react'
import type { ScrollTarget } from './use-scroll-sync'
import type { UIActionBroadcastPayload } from '@/modules/collaboration/contracts/ui'
import type { ORDERType } from '@/modules/resume/contracts/fields'
import { useCallback, useEffect, useRef } from 'react'
import { toast } from 'sonner'
import useResumeStore from '@/modules/resume/store/form'

interface UseRemoteCollaborationActionOptions {
  followMode: boolean
  isApplyingRemote: RefObject<boolean>
  setDrawerOpen: (open: boolean) => void
  updateActiveTabId: (id: ORDERType) => void
  animateRemoteScrollTo: (target: ScrollTarget, position: number) => void
}

export function useRemoteCollaborationAction({
  followMode,
  isApplyingRemote,
  setDrawerOpen,
  updateActiveTabId,
  animateRemoteScrollTo,
}: UseRemoteCollaborationActionOptions) {
  const releaseApplyingFrameRef = useRef<number | null>(null)

  const handleRemoteAction = useCallback(
    (payload: UIActionBroadcastPayload) => {
      if (!followMode) {
        return
      }

      isApplyingRemote.current = true

      switch (payload.action.kind) {
        case 'drawer-toggle':
          setDrawerOpen(payload.action.open)

          toast.info(
            `${payload.userName} ${payload.action.open ? '打开' : '关闭'}了编辑抽屉`,
            {
              duration: 2000,
              position: 'bottom-left',
            },
          )

          break

        case 'tab-switch':
          updateActiveTabId(payload.action.tabId)
          break

        case 'section-toggle':
          useResumeStore
            .getState()
            .setSectionOpen(payload.action.tabId, payload.action.open)

          break

        case 'scroll':
          animateRemoteScrollTo(payload.action.target, payload.action.position)
          break
      }

      if (releaseApplyingFrameRef.current !== null) {
        cancelAnimationFrame(releaseApplyingFrameRef.current)
      }

      releaseApplyingFrameRef.current = requestAnimationFrame(() => {
        releaseApplyingFrameRef.current = null
        isApplyingRemote.current = false
      })
    },
    [
      animateRemoteScrollTo,
      followMode,
      isApplyingRemote,
      setDrawerOpen,
      updateActiveTabId,
    ],
  )

  useEffect(() => {
    return () => {
      if (releaseApplyingFrameRef.current !== null) {
        cancelAnimationFrame(releaseApplyingFrameRef.current)
      }

      isApplyingRemote.current = false
    }
  }, [isApplyingRemote])

  return handleRemoteAction
}
