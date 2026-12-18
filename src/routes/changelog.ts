import { preloadComponent } from '@/lib/preload-component'

export const changelogPage = preloadComponent(
  () => import('@/pages/changelog/components/changelog-page'),
)
