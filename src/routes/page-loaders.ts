import { preloadComponent } from '@/lib/loading/preload-component'

export const workspaceHomePage = preloadComponent(
  () => import('@/pages/index/components/workspace-page'),
)

export const resumeLibraryPage = preloadComponent(
  () => import('@/pages/resume/components/library-page'),
)

export const experiencePage = preloadComponent(
  () => import('@/pages/experience/components/archive-page'),
)
