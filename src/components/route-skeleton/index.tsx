import { getEditorOpening } from '@/routes/editor-opening'
import { PageLoading } from '@/components/page-loading'
import { AuthLayout } from '@/components/layout/auth-layout'
import { Skeleton } from '@/components/ui/skeleton'
import { PageHeader, PageTitle } from '@/components/layout/page-layout'
import {
  FormSkeleton,
  LoadingRegion,
  PaperSkeleton,
} from '@/components/loading-skeleton'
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
import { SharePageSkeleton } from '@/components/page-skeletons/share'
import { TemplatePageSkeleton } from '@/components/page-skeletons/template'
import { TrackerPageSkeleton } from '@/components/page-skeletons/tracker'
import { ResumeLibrarySkeleton } from '@/components/resume/library-skeleton'
import { normalizePath, paths } from '@/routes/policy'

const authPages: Record<string, { title: string; rows: number }> = {
  '/login': { title: '登录', rows: 2 },
  '/sign-up': { title: '注册', rows: 3 },
  '/forgot-password': { title: '找回密码', rows: 1 },
  '/reset-password': { title: '设置新密码', rows: 2 },
}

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
    return (
      <LoadingRegion
        label='正在加载简历'
        className='min-h-dvh bg-muted/30 px-4 py-6 sm:px-6'
      >
        <PaperSkeleton className='mx-auto max-w-[794px] shadow-sm' />
      </LoadingRegion>
    )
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

  const authPage = authPages[path]

  if (authPage) {
    return (
      <AuthLayout>
        {path === '/reset-password' ? (
          <PageHeader title={authPage.title} />
        ) : (
          <div className='text-center'>
            <div className='mx-auto flex h-28 items-center justify-center [@media(max-height:740px)]:h-20 [@media(max-height:580px)]:h-14'>
              <Skeleton className='h-4/5 aspect-[1.35] rounded-xl' />
            </div>
            <PageTitle className='mt-3'>{authPage.title}</PageTitle>
          </div>
        )}
        <FormSkeleton
          label={label}
          rows={authPage.rows}
          className={
            path === '/reset-password'
              ? 'px-0 pt-(--page-section-gap)'
              : 'px-0 pt-6 pb-0 [&_.h-9]:h-11'
          }
        />
        {path !== '/reset-password' && (
          <>
            <Skeleton className='mt-6 h-11 w-full' />
            <Skeleton className='mx-auto mt-5 h-5 w-32' />
          </>
        )}
      </AuthLayout>
    )
  }

  if (path === '/changelog') {
    return <ChangelogPageSkeleton />
  }

  return <PageLoading label={label} />
}
