import { getEditorOpening } from '@/routes/editor/opening'
import { PageLoading } from '@/components/page-loading'
import { AuthPageSkeleton } from '@/components/page-skeletons/auth'
import { LoadingRegion, PaperSkeleton } from '@/components/loading-skeleton'
import { AssistantPageSkeleton } from '@/components/page-skeletons/assistant'
import { ChangelogPageSkeleton } from '@/components/page-skeletons/changelog'
import { DashboardPageSkeleton } from '@/components/page-skeletons/dashboard'
import {
  ExperiencePageSkeleton,
  ExperienceReadingSkeleton,
} from '@/components/page-skeletons/experience'
import {
  getExperienceTarget,
  type ExperienceLocationState,
} from '@/routes/experience-target'
import { HistoryPageSkeleton } from '@/components/page-skeletons/history'
import { OptimizePageSkeleton } from '@/components/page-skeletons/optimize'
import { ProfilePageSkeleton } from '@/components/page-skeletons/profile'
import {
  ReadingSkeleton,
  SharePageSkeleton,
} from '@/components/page-skeletons/share'
import { TemplatePageSkeleton } from '@/components/page-skeletons/template'
import { TrackerPageSkeleton } from '@/components/page-skeletons/tracker'
import { ResumeLibrarySkeleton } from '@/components/resume/library-skeleton'
import { normalizePath, paths } from '@/routes/policy'

// 骨架随外壳就绪，避免先显示通用占位、再切换页面骨架。
export function RouteSkeleton({
  pathname,
  label = '正在加载页面',
  guest = false,
  location,
  shellPending = false,
}: {
  pathname: string
  label?: string
  guest?: boolean
  shellPending?: boolean
  location?: { search: string; state: ExperienceLocationState | null }
}) {
  const path = normalizePath(pathname)

  if (path === paths.library) return <ResumeLibrarySkeleton />
  if (path === paths.home) return <DashboardPageSkeleton guest={guest} />
  if (path === paths.template) return <TemplatePageSkeleton />
  if (path === paths.tracker) return <TrackerPageSkeleton />
  if (path === paths.optimize) return <OptimizePageSkeleton />
  if (path === paths.share) return <SharePageSkeleton />
  if (path === paths.experience) {
    const target =
      location && getExperienceTarget(location.search, location.state)

    return target ? (
      <ExperienceReadingSkeleton
        search={location.search}
        blockId={target.blockId}
      />
    ) : (
      <ExperiencePageSkeleton />
    )
  }
  if (path === paths.history) return <HistoryPageSkeleton />
  if (path === '/profile' || path === '/settings')
    return <ProfilePageSkeleton />
  if (path.startsWith(paths.assistant))
    return <AssistantPageSkeleton shellPending={shellPending} />

  if (path.startsWith(paths.share + '/view/')) {
    return <ReadingSkeleton />
  }

  if (path === paths.editor) {
    return (
      <LoadingRegion
        label='正在加载简历'
        className='relative flex h-full min-h-0 min-w-0 flex-1 overflow-auto p-3 md:p-8'
      >
        {getEditorOpening() ?? (
          <PaperSkeleton className='mx-auto max-w-[794px] self-start shadow-sm' />
        )}
      </LoadingRegion>
    )
  }

  if (
    path === '/login' ||
    path === '/sign-up' ||
    path === '/forgot-password' ||
    path === '/reset-password'
  )
    return <AuthPageSkeleton path={path} label={label} />

  if (path === '/changelog') {
    return <ChangelogPageSkeleton />
  }

  return <PageLoading label={label} />
}
