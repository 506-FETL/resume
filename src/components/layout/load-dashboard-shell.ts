import { preloadComponent } from '@/lib/preload-component'
import { preloadNavUser } from '../dashboard/load-nav-user'

export const dashboardShell = preloadComponent(() => {
  return import('./dashboard-shell').then(({ DashboardShell }) => {
    if (window.matchMedia('(min-width: 768px)').matches) preloadNavUser()

    return { default: DashboardShell }
  })
})
