import { mobileNavigation } from './load'
import { deferDialog } from '@/components/deferred-dialog'
import { useMobileSidebarOpen, useSidebar } from '../sidebar-context'
import type { MobileSidebarProps } from './types'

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
