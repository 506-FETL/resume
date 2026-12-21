import { mobileNavigation } from '@/routes/mobile-navigation'
import { deferDialog } from '@/components/deferred-dialog'
import { useMobileSidebarOpen, useSidebar } from '../sidebar-context'
import type { MobileSidebarProps } from './types'

// 与 Base UI DrawerPopup 保持一致。首次挂载后才注册会触发整页二次样式计算。
// 在窄屏侧栏模块初始化时准备，保持抽屉和账户菜单按需下载。
if (
  typeof CSS !== 'undefined' &&
  'registerProperty' in CSS &&
  window.matchMedia('(max-width: 767px)').matches
) {
  for (const [name, syntax, initialValue] of [
    ['--drawer-swipe-movement-x', '<length>', '0px'],
    ['--drawer-swipe-movement-y', '<length>', '0px'],
    ['--drawer-snap-point-offset', '<length>', '0px'],
    ['--drawer-swipe-progress', '<number>', '0'],
    ['--drawer-swipe-strength', '<number>', '1'],
  ]) {
    try {
      CSS.registerProperty({ name, syntax, initialValue, inherits: false })
    } catch (error) {
      // 其他入口的抽屉可能已经完成注册。
      if (
        error instanceof DOMException &&
        error.name === 'InvalidModificationError'
      )
        continue

      throw error
    }
  }
}

const Navigation = deferDialog(mobileNavigation.load, '主导航')

export const preloadMobileNavigation = Navigation.preload

export function MobileSidebarDeferred(props: MobileSidebarProps) {
  const openMobile = useMobileSidebarOpen()
  const { setOpenMobile } = useSidebar()

  return (
    <Navigation open={openMobile} onClose={() => setOpenMobile(false)}>
      {(Panel) => <Panel {...props} />}
    </Navigation>
  )
}
