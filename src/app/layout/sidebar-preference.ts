export const DASHBOARD_SIDEBAR_WIDTH = '14rem'

export { SIDEBAR_WIDTH_ICON } from '@/components/ui/sidebar/dimensions'

export function readSidebarOpen() {
  try {
    return localStorage.getItem('sidebarOpen') !== 'false'
  } catch {
    return true
  }
}
