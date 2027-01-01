import { preloadComponent } from '@/lib/loading/preload-component'

export const authSession = preloadComponent(() => import('./index'))
