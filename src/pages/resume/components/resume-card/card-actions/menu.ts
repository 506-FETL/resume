import { loadComponent } from '@/lib/loading/load-component'
import { preloadComponent } from '@/lib/loading/preload-component'

export const libraryMenu = preloadComponent(
  loadComponent(() => import('./card-menu'), 'default', 'card-menu'),
)
