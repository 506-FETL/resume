import { loadComponent } from '@/lib/load-component'
import { preloadComponent } from '@/lib/preload-component'

export const navUser = preloadComponent(
  loadComponent(() => import('./nav-user'), 'NavUser', 'nav-user'),
)

export function preloadNavUser() {
  if (!navUser.ready) navUser.load().catch(() => {})
}
