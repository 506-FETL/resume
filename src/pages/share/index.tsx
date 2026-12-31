import { ShareDialogRowsContext } from '@/modules/share/flows/hooks/use-share-dialog-snapshot'
import { lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import ManagementDialogs from './components/management-dialogs'
import { motion } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { PageLayout } from '@/components/layout/page-layout'
import Content from './components/content'
import Header from './components/header'
import { SHARE_MOTION } from '@/modules/share/flows/const'
import { ManagementContext, useManagementQueries } from './hooks/use-management'

const JobContextBar = lazy(() =>
  import('@/app/job-context').then(({ JobContextBar }) => ({
    default: JobContextBar,
  })),
)

export default function Management() {
  const management = useManagementQueries()

  const [params] = useSearchParams()
  const { start } = management
  const reduceMotion = useReducedMotion()

  return (
    <ManagementContext value={management}>
      <PageLayout workspace>
        <motion.div
          initial={false}
          animate={SHARE_MOTION.page.animate}
          transition={{
            ...SHARE_MOTION.page.transition,
            duration: reduceMotion ? 0 : SHARE_MOTION.page.transition.duration,
          }}
          className='flex min-h-0 min-w-0 flex-1 flex-col gap-5 sm:gap-7 [@media(max-height:500px)]:gap-2'
        >
          <div className='shrink-0 space-y-4 sm:space-y-6 [@media(max-height:500px)]:space-y-2'>
            <div className='empty:hidden [@media(max-height:500px)]:[&>div]:flex-nowrap [@media(max-height:500px)]:[&_a]:h-9'>
              {params.get('jobId') && (
                <Suspense fallback={null}>
                  <JobContextBar />
                </Suspense>
              )}
            </div>
            <Header showManagement={!start} />
          </div>
          <Content showManagement={!start} />
          <ShareDialogRowsContext value={management.pageShares}>
            <ManagementDialogs />
          </ShareDialogRowsContext>
        </motion.div>
      </PageLayout>
    </ManagementContext>
  )
}
