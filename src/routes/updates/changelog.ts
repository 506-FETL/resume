import { preloadComponent } from '@/lib/loading/preload-component'

export const changelogPage = preloadComponent(
  () => import('@/pages/changelog/components/changelog-page'),
)
