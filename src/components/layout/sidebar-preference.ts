export const DASHBOARD_SIDEBAR_WIDTH = '14rem'

export const SIDEBAR_WIDTH_ICON = '3rem'

export function readSidebarOpen() {
  try {
    return localStorage.getItem('sidebarOpen') !== 'false'
  } catch {
    return true
  }
}
