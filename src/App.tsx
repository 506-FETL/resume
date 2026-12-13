import { AnimatePresence } from 'motion/react'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useLocation, useRoutes } from 'react-router-dom'
import routes from '~react-pages'
import { AuthRequired } from '@/components/auth-required'
import { PresencePage } from '@/components/motion/presence-item'
import { MotionProvider } from '@/components/motion/motion-provider'
import { dashboardShell } from '@/components/layout/load-dashboard-shell'
import { DashboardOpening } from '@/components/layout/dashboard-opening'
import { RouteSkeleton } from '@/components/route-skeleton'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { DURATION, EASE } from '@/lib/motion'
import { hasAuthCallback } from '@/lib/auth/recovery-callback'
import { ACCOUNT_PAGES } from '@/routes/account-pages'
import { describeRoute, paths } from '@/routes/policy'
import { selectWorkspaceVisit } from '@/routes/visit'
import useUpgradeDialogStore from '@/store/upgrade-dialog'
import useUserStore from '@/store/user'

const DeferredDashboardShell = lazy(dashboardShell.load)

const JobContextGate = lazy(() =>
  import('@/components/job-context').then((module) => ({
    default: module.JobContextGate,
  })),
)

const UpgradeDialog = lazy(() =>
  import('@/components/quota/upgrade-dialog').then((module) => ({
    default: module.UpgradeDialog,
  })),
)

const loadAuthSession = () => import('@/components/auth-session')

const loadRecoveryGate = () =>
  import('@/pages/reset-password/components/recovery-gate')

function App() {
  const [DashboardShell] = useState(
    () => dashboardShell.ready ?? DeferredDashboardShell,
  )

  const [AuthSession] = useState(() => lazy(loadAuthSession))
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

  const route = useMemo(
    () => describeRoute(location.pathname, location.search, hasAuthCallback),
    [location.pathname, location.search],
  )

  useEffect(() => {
    selectWorkspaceVisit(route, location.key)
  }, [route, location.key])

  const assistantPage = route.path === paths.assistant

  const isAssistantRoute =
    assistantPage || route.path.startsWith(paths.assistant + '/')

  const isShareViewRoute = route.isShareView
  const accountPage = ACCOUNT_PAGES[route.path]

  const contextualElement = route.jobGate ? (
    <JobContextGate>{element}</JobContextGate>
  ) : (
    element
  )

  const page = accountPage ? (
    <AuthRequired {...accountPage}>{contextualElement}</AuthRequired>
  ) : (
    contextualElement
  )

  const guardedPage = hasAuthCallback ? (
    <RecoveryGate>{page}</RecoveryGate>
  ) : (
    page
  )

  return (
    <ThemeProvider defaultTheme='system' storageKey='vite-ui-theme'>
      <MotionProvider>
        <Suspense fallback={null}>
          <AuthSession />
        </Suspense>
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
                <Suspense
                  fallback={
                    <RouteSkeleton
                      pathname={location.pathname}
                      guest={authStatus === 'anonymous'}
                    />
                  }
                >
                  {guardedPage}
                </Suspense>
              ) : (
                <Suspense
                  fallback={
                    <DashboardOpening
                      fullBleed={assistantPage && authStatus !== 'anonymous'}
                    >
                      <RouteSkeleton
                        shellPending
                        pathname={location.pathname}
                        location={location}
                        guest={authStatus === 'anonymous'}
                      />
                    </DashboardOpening>
                  }
                >
                  <DashboardShell
                    routeKey={location.pathname}
                    fullBleed={isAssistantRoute && authStatus !== 'anonymous'}
                  >
                    <Suspense
                      fallback={
                        <RouteSkeleton
                          pathname={location.pathname}
                          location={location}
                          guest={authStatus === 'anonymous'}
                        />
                      }
                    >
                      {guardedPage}
                    </Suspense>
                  </DashboardShell>
                </Suspense>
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
