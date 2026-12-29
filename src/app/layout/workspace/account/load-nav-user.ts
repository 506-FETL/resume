import { backgroundFailure } from '@/lib/diagnostics'
import { loadComponent } from '@/lib/loading/load-component'
import { preloadComponent } from '@/lib/loading/preload-component'

export const navUser = preloadComponent(
  loadComponent(() => import('./nav-user'), 'NavUser', 'nav-user'),
)

export function preloadNavUser() {
  if (!navUser.ready) navUser.load().catch(backgroundFailure.script)
}
