import { backgroundFailure } from '@/lib/diagnostics'
import { latestResumes } from '../../opening-cards'
import type { Resume } from '../../types'
import { lazy, Suspense, useEffect, useMemo } from 'react'
import { DashboardLayout } from '@/modules/workspace/dashboard/layout'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import AnimatedContent from '@/components/motion/animated-content'
import { PageLayout } from '@/components/layout/page-layout'
import { Button } from '@/components/ui/button'
import { useIsMobile } from '@/hooks/viewport/use-mobile'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import { RecentResumesSkeleton } from '@/modules/workspace/dashboard/skeleton'
import { DashboardPageSkeleton } from '@/app/page-skeletons/dashboard'
import useUserStore from '@/modules/identity/store'
import DeferredCreation from '@/modules/resume/creation/components/deferred-creation'
import { StorageNote } from '@/modules/resume/creation/components/storage-note'
import { useCreationDialog } from '@/modules/resume/creation/hooks/use-creation-dialog'
import RecentResumeCard from '../recent-resume-card'
import Entry from '../entry'
import Header from '../header'
import GettingStarted from '@/modules/workspace/dashboard/getting-started'
import ImportDraftNotice from '../import-draft'
import { useDashboardMode } from '../../hooks/use-dashboard-mode'
import {
  ActivityCard,
  AtsTrendCard,
  FunnelCard,
  JobPriorities,
} from '../insight-cards'
import StatisticalCard from '../statistical-card'
import { TodoCard } from '../todo'
import {
  useDashboardExtras,
  useDashboardInsights,
  guestResources,
  type DashboardResources,
  useDashboardTimeline,
} from '../../insights'
import useIndexStore from '../../store'
import { selectWorkspaceData, isWorkspaceHome } from '@/routes/workspace/home'
import { hasAuthCallback } from '@/modules/identity/adapters/callback'

const EMPTY_RESUMES: Resume[] = []

function LoginStatus() {
  const visible = useDelayedBusy(true, 1500)
  const retry = useDelayedBusy(true, 8000)

  return (
    <div className='absolute inset-x-0 top-28 flex justify-center'>
      <div
        role='status'
        className={
          visible
            ? 'flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm shadow-sm'
            : 'sr-only'
        }
      >
        {retry ? '登录确认时间较长' : '正在确认登录状态…'}
        {retry && (
          <Button
            size='sm'
            variant='outline'
            onClick={() => window.location.reload()}
          >
            刷新重试
          </Button>
        )}
      </div>
    </div>
  )
}

// 游客只读取本地简历，登录后才加载统计查询。
const AccountDashboard = lazy(async () => {
  const { useDashboardResources } =
    await import('../../hooks/dashboard-insights/resources')

  return {
    default: function AccountDashboard() {
      const resources = useDashboardResources()

      return <DashboardContent resources={resources} />
    },
  }
})

export default function DashboardPage() {
  const signedIn = useUserStore((state) => !!state.currentUser)

  if (!signedIn) return <DashboardContent resources={guestResources} />

  return (
    <Suspense fallback={<DashboardPageSkeleton />}>
      <AccountDashboard />
    </Suspense>
  )
}

function DashboardContent({ resources }: { resources: DashboardResources }) {
  const mobile = useIsMobile()
  const user = useUserStore((state) => state.currentUser)
  const authStatus = useUserStore((state) => state.authStatus)
  const { openCreate, dialogProps } = useCreationDialog()

  const retrySource = useIndexStore((s) => s.retrySource)
  const accountId = useIndexStore((s) => s.accountId)
  const cloudState = useIndexStore((s) => s.cloud)
  const localState = useIndexStore((s) => s.local)

  const accountMatches =
    authStatus !== 'unknown' && accountId === (user?.id ?? null)

  const recentResumes = useMemo(() => {
    if (!accountMatches) return EMPTY_RESUMES

    return latestResumes(cloudState.items, localState.items)
  }, [accountMatches, cloudState.items, localState.items])

  const isOnline = Boolean(user)
  const cloudHasLoaded = accountMatches && cloudState.hasLoaded
  const resumeCount = accountMatches ? cloudState.total + localState.total : 0
  const resumeError = accountMatches && (cloudState.error || localState.error)

  const cloudUnavailable =
    accountMatches && Boolean(cloudState.error) && !cloudHasLoaded

  const resumesLoading =
    !accountMatches ||
    (cloudState.loading && !cloudState.hasLoaded) ||
    (localState.loading && !localState.hasLoaded)

  const insights = useDashboardInsights(
    cloudHasLoaded ? cloudState.total : undefined,
    resources,
  )

  const extras = useDashboardExtras(resources)
  const timeline = useDashboardTimeline(resources)

  const resumesReady =
    accountMatches &&
    cloudState.hasLoaded &&
    localState.hasLoaded &&
    !resumeError

  const mode = useDashboardMode({
    accountMatches,
    resumeCount,
    resumesConfirmedEmpty: resumesReady,
    jobsCount: resources.jobs.data.total,
    jobsConfirmedEmpty: resources.jobs.hasLoaded && !resources.jobs.error,
  })

  const firstResume = resumesReady && resumeCount === 0

  useEffect(() => {
    // 恢复链接等待会话门禁通过后，才从实际首页启动读取。
    if (hasAuthCallback && isWorkspaceHome(window.location.pathname))
      selectWorkspaceData(true)
  }, [])

  const withJobs = mode === 'workspace'

  const jobsUnavailable = Boolean(
    resources.jobs.error && !resources.jobs.hasLoaded,
  )

  const atsUnavailable = Boolean(
    resources.ats.error && !resources.ats.hasLoaded,
  )

  function errorFor(key: keyof typeof resources, label: string) {
    const resource = resources[key]

    return (
      resource.error && (
        <ResourceError
          label={label}
          hasLoaded={resource.hasLoaded}
          retry={resource.retry}
        />
      )
    )
  }

  function prepareDistribution() {
    if (extras.funnel.some((item) => item.count > 0))
      import('../insight-cards/funnel-chart').catch(backgroundFailure.script)
  }

  return (
    <PageLayout>
      <AnimatedContent
        key={user?.id ?? 'guest'}
        animationKey={firstResume ? 'start' : mode}
        mode='popLayout'
      >
        {mode === 'pending' ? (
          <DashboardPageSkeleton contentOnly pendingStatus={<LoginStatus />} />
        ) : (
          <DashboardLayout
            recent={
              <>
                {firstResume ? (
                  <GettingStarted
                    isAuthenticated={isOnline}
                    onCreate={openCreate}
                  />
                ) : (
                  <Header
                    total={
                      cloudHasLoaded && localState.hasLoaded
                        ? resumeCount
                        : undefined
                    }
                    onCreate={openCreate}
                  >
                    <AnimatedContent
                      mode='popLayout'
                      animationKey={
                        recentResumes.length
                          ? 'resumes'
                          : resumesLoading
                            ? 'loading'
                            : 'empty'
                      }
                    >
                      {recentResumes.length ? (
                        <div
                          className={
                            mobile
                              ? 'recent-list'
                              : recentResumes.length === 1
                                ? 'resume-spread resume-single'
                                : 'resume-spread'
                          }
                        >
                          {recentResumes.map((resume) => (
                            <RecentResumeCard
                              key={`${accountId ?? 'guest'}:${resume.isOffline ? 'local' : 'cloud'}:${resume.resume_id}`}
                              resume={resume}
                              accountId={accountId}
                              mobile={mobile}
                              pending={
                                !resume.isOffline &&
                                !cloudHasLoaded &&
                                cloudState.loading
                              }
                            />
                          ))}
                        </div>
                      ) : resumesLoading ? (
                        <RecentResumesSkeleton />
                      ) : null}
                    </AnimatedContent>
                    {accountMatches && cloudState.error && (
                      <ResourceError
                        label='云端简历'
                        hasLoaded={
                          cloudState.hasLoaded || cloudState.items.length > 0
                        }
                        retry={() => retrySource('cloud')}
                      />
                    )}
                    {accountMatches && localState.error && (
                      <ResourceError
                        label='本地简历'
                        hasLoaded={localState.hasLoaded}
                        retry={() => retrySource('local')}
                      />
                    )}
                  </Header>
                )}
                {!isOnline && recentResumes.length > 0 && (
                  <StorageNote online={false} hasResume />
                )}
                <ImportDraftNotice
                  onResume={(event) => openCreate(event, 'resume')}
                />
              </>
            }
            agenda={
              withJobs && (
                <>
                  <TodoCard
                    unavailable={
                      cloudUnavailable || jobsUnavailable || atsUnavailable
                    }
                    actions={insights.actions}
                    loading={insights.loading}
                  />
                  <JobPriorities resource={resources.jobs} />
                  {errorFor('jobs', '岗位')}
                  <ActivityCard
                    activity={extras.activity}
                    loading={extras.activityLoading}
                    edits={resources.weeklyEdits}
                    jobs={resources.jobs}
                  />
                  {errorFor('weeklyEdits', '本周编辑次数')}
                </>
              )
            }
            overview={
              withJobs && (
                <div>
                  <StatisticalCard
                    insights={insights}
                    jobsUnavailable={jobsUnavailable}
                    atsUnavailable={atsUnavailable}
                  />
                  {errorFor('ats', 'ATS 检测')}
                </div>
              )
            }
            charts={
              withJobs && (
                <Tabs defaultValue='trend'>
                  <TabsList
                    variant='line'
                    aria-label='求职图表'
                    className='w-full justify-start gap-6 border-b px-0'
                  >
                    <TabsTrigger className='flex-none px-0' value='trend'>
                      ATS 分数趋势
                    </TabsTrigger>
                    <TabsTrigger
                      className='flex-none px-0'
                      value='stages'
                      onPointerEnter={prepareDistribution}
                      onFocus={prepareDistribution}
                      onPointerDown={prepareDistribution}
                    >
                      岗位分布
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent value='trend'>
                    <AtsTrendCard
                      trend={extras.atsTrend}
                      loading={extras.atsTrendLoading}
                      unavailable={Boolean(
                        resources.trend.error && !resources.trend.hasLoaded,
                      )}
                    />
                    {errorFor('trend', 'ATS 分数趋势')}
                  </TabsContent>
                  <TabsContent value='stages'>
                    <FunnelCard
                      funnel={extras.funnel}
                      loading={extras.funnelLoading}
                      unavailable={jobsUnavailable}
                    />
                  </TabsContent>
                </Tabs>
              )
            }
            events={
              <>
                <Entry
                  timeline={timeline}
                  unavailable={
                    jobsUnavailable ||
                    Boolean(
                      resources.versions.error && !resources.versions.hasLoaded,
                    )
                  }
                />
                {errorFor('versions', '版本动态')}
              </>
            }
          />
        )}
      </AnimatedContent>
      <DeferredCreation
        {...dialogProps}
        hasResumes={recentResumes.some(
          (item) => item.derived_status !== 'generating',
        )}
        online={isOnline}
      />
    </PageLayout>
  )
}

function ResourceError({
  label,
  hasLoaded,
  retry,
}: {
  label: string
  hasLoaded: boolean
  retry: () => void
}) {
  return (
    <div
      role='status'
      className='flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm'
    >
      <span className='text-muted-foreground'>
        {label}：{hasLoaded ? '刷新失败，保留上次数据' : '— 加载失败'}
      </span>
      <Button size='sm' variant='ghost' onClick={retry}>
        重试
      </Button>
    </div>
  )
}
