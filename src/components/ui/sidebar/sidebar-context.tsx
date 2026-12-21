/* eslint-disable react-refresh/only-export-components */
'use client'

import * as React from 'react'
import { SIDEBAR_WIDTH_ICON } from '@/components/layout/sidebar-preference'
import { useIsMobile } from '@/hooks/use-mobile'
import { cn } from '@/lib/utils'

export const SIDEBAR_COOKIE_NAME = 'sidebar_state'

export const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 7

export const SIDEBAR_WIDTH = '16rem'

export const SIDEBAR_WIDTH_MOBILE = '18rem'

export { SIDEBAR_WIDTH_ICON }

interface SidebarContextProps {
  state: 'expanded' | 'collapsed'
  open: boolean
  setOpen: (open: boolean) => void
  setOpenMobile: (open: boolean) => void
  isMobile: boolean
  toggleSidebar: () => void
  mobileTriggerRef: React.RefObject<HTMLButtonElement | null>
}

// 手机抽屉切换时，编辑器和桌面布局无需跟随菜单一起重渲染。
const MobileOpenContext = React.createContext(false)

export function useMobileSidebarOpen() {
  return React.use(MobileOpenContext)
}

const SidebarContext = React.createContext<SidebarContextProps | null>(null)

export function useSidebar() {
  const context = React.use(SidebarContext)

  if (!context) {
    throw new Error('useSidebar must be used within a SidebarProvider.')
  }

  return context
}

export function SidebarProvider({
  defaultOpen = true,
  open: openProp,
  onOpenChange: setOpenProp,
  className,
  style,
  children,
  ...props
}: React.ComponentProps<'div'> & {
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const isMobile = useIsMobile()
  const mobileTriggerRef = React.useRef<HTMLButtonElement>(null)
  const [openMobile, setOpenMobile] = React.useState(false)

  const [_open, _setOpen] = React.useState(defaultOpen)
  const open = openProp ?? _open

  const setOpen = React.useCallback(
    (value: boolean | ((value: boolean) => boolean)) => {
      const openState = typeof value === 'function' ? value(open) : value

      if (setOpenProp) {
        setOpenProp(openState)
      } else {
        _setOpen(openState)
      }

      document.cookie = `${SIDEBAR_COOKIE_NAME}=${openState}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`
    },
    [setOpenProp, open],
  )

  const toggleSidebar = React.useCallback(() => {
    return isMobile ? setOpenMobile((open) => !open) : setOpen((open) => !open)
  }, [isMobile, setOpen, setOpenMobile])

  // NOTE：因为本项目需要使用报告富文本编辑器，避免和编辑器快捷键冲突，暂时注释掉侧边栏快捷键功能

  const state = open ? 'expanded' : 'collapsed'

  const contextValue = React.useMemo<SidebarContextProps>(
    () => ({
      state,
      open,
      setOpen,
      isMobile,
      setOpenMobile,
      toggleSidebar,
      mobileTriggerRef,
    }),
    [state, open, setOpen, isMobile, setOpenMobile, toggleSidebar],
  )

  return (
    <SidebarContext value={contextValue}>
      <MobileOpenContext value={openMobile}>
        <div
          data-slot='sidebar-wrapper'
          style={
            {
              '--sidebar-width': SIDEBAR_WIDTH,
              '--sidebar-width-icon': SIDEBAR_WIDTH_ICON,
              ...style,
            } as React.CSSProperties
          }
          className={cn(
            'group/sidebar-wrapper flex min-h-svh w-full has-[>[data-variant=inset]]:bg-sidebar',
            className,
          )}
          {...props}
        >
          {children}
        </div>
      </MobileOpenContext>
    </SidebarContext>
  )
}
