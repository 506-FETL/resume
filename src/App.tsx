import { AuthRequired } from '@/app/auth-required'
import { DashboardLayout } from '@/app/layout/workspace/dashboard-layout'
import { dashboardShell } from '@/app/layout/workspace/load-dashboard-shell'
import { RouteSkeleton } from '@/app/route-skeleton'
import { MotionProvider } from '@/components/motion/motion-provider'
import { PresencePage } from '@/components/motion/presence-item'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { usePreloadedComponent } from '@/hooks/loading/use-preloaded-component'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { hasAuthCallback } from '@/modules/identity/adapters/callback'
import { authSession } from '@/modules/identity/flows/components/auth-session/load'
import useUserStore from '@/modules/identity/store'
import useUpgradeDialogStore from '@/modules/model/store/upgrade-dialog'
import { ACCOUNT_PAGES } from '@/routes/account/pages'
import { describeRoute, paths } from '@/routes/policy'
import { selectWorkspaceVisit } from '@/routes/visit'
import { AnimatePresence } from 'motion/react'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useLocation, useRoutes } from 'react-router-dom'
import routes from '~react-pages'

const QueryProvider = lazy(() => import('@/lib/data/query-provider'))

const JobContextGate = lazy(() =>
  import('@/app/job-context').then((module) => ({
    default: module.JobContextGate,
  })),
)

const UpgradeDialog = lazy(() =>
  import('@/modules/model/flows/components/quota/upgrade-dialog').then(
    (module) => ({
      default: module.UpgradeDialog,
    }),
  ),
)

const loadRecoveryGate = () =>
  import('@/pages/reset-password/components/recovery-gate')

function App() {
  const AuthSession = usePreloadedComponent(authSession)
  const [RecoveryGate] = useState(() => lazy(loadRecoveryGate))

  const element = useRoutes(routes)
  const location = useLocation()
  const reduceMotion = useReducedMotion()
  const upgradeOpen = useUpgradeDialogStore((state) => state.open)
  const [upgradeMounted, setUpgradeMounted] = useState(false)

  useEffect(() => {
    if (upgradeOpen) setUpgradeMounted(true)
  }, [upgradeOpen])

  const authStatus = useUserStore((state) => state.authStatus)

  const owner = useUserStore((s) =>
    s.authStatus === 'unknown' ? undefined : (s.currentUser?.id ?? null),
  )

  const route = useMemo(
    () => describeRoute(location.pathname, location.search, hasAuthCallback),
    [location.pathname, location.search],
  )

  useEffect(() => {
    selectWorkspaceVisit(route, owner)
  }, [route, owner, location.key])

  const isAssistantRoute =
    route.path === paths.assistant ||
    route.path.startsWith(paths.assistant + '/')

  const isShareViewRoute = route.isShareView

  const shell = usePreloadedComponent(dashboardShell, !isShareViewRoute)

  const accountPage = ACCOUNT_PAGES[route.path]

  const contextualElement = route.jobGate ? (
    <JobContextGate>{element}</JobContextGate>
  ) : (
    element
  )

  const page = accountPage ? (
    <AuthRequired {...accountPage}>
      <QueryProvider>{contextualElement}</QueryProvider>
    </AuthRequired>
  ) : (
    contextualElement
  )

  const skeleton = (
    <RouteSkeleton
      pathname={location.pathname}
      location={location}
      guest={authStatus === 'anonymous'}
    />
  )

  const guardedPage = hasAuthCallback ? (
    <RecoveryGate fallback={skeleton}>{page}</RecoveryGate>
  ) : (
    page
  )

  return (
    <ThemeProvider defaultTheme='system' storageKey='vite-ui-theme'>
      <MotionProvider>
        {AuthSession && <AuthSession />}
        <div tabIndex={-1} className='h-dvh w-full outline-none'>
          <AnimatePresence mode='wait' initial={false}>
            <PresencePage
              key={isShareViewRoute ? 'share' : 'dashboard'}
              initial={{ opacity: reduceMotion ? 1 : 0 }}
              animate={{ opacity: 1 }}
              exit={{
                opacity: 0,
                transition: {
                  duration: reduceMotion ? 0 : DURATION.fast,
                  ease: EASE.in,
                },
              }}
              transition={{
                duration: reduceMotion ? 0 : DURATION.base,
                ease: EASE.out,
              }}
              className='h-dvh w-full'
            >
              {isShareViewRoute ? (
                <Suspense fallback={skeleton}>{guardedPage}</Suspense>
              ) : (
                <DashboardLayout
                  shell={shell}
                  routeKey={location.pathname}
                  fullBleed={isAssistantRoute && authStatus !== 'anonymous'}
                >
                  <Suspense fallback={skeleton}>
                    {shell || (accountPage && authStatus === 'anonymous')
                      ? guardedPage
                      : skeleton}
                  </Suspense>
                </DashboardLayout>
              )}
            </PresencePage>
          </AnimatePresence>
        </div>
        <Toaster position='top-right' richColors />
        {!isShareViewRoute && (upgradeOpen || upgradeMounted) && (
          <Suspense fallback={null}>
            <UpgradeDialog />
          </Suspense>
        )}
      </MotionProvider>
    </ThemeProvider>
  )
}

export default App
