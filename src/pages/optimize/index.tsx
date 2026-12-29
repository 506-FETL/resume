import { useSearchParams } from 'react-router-dom'
import { prepareOptimizeReport } from '@/routes/optimization/prepare'
import { useJobContextStore } from '@/store/tracker/job-context'
import { JobContextBar } from '@/modules/tracker/flows/components/job-context/bar'
import { useEffect } from 'react'
import { PageLayout } from '@/components/layout/page-layout'
import AdvancedTools from './components/advanced-tools'
import IssueAnalysis from './components/analysis'
import OptimizeDashboard from './components/dashboard'
import Header from './components/header'
import { OptimizeReportSkeleton } from '@/app/page-skeletons/optimize'
import useAtsStore from './store'
import useUserStore from '@/store/user'

function Optimize() {
  const selected = useAtsStore((s) => s.selectedResumeId)
  const reportId = useAtsStore((s) => s.currentAtsConfig?.id)
  const loading = useAtsStore((s) => s.loading)
  const jobContext = useJobContextStore((state) => state.context)
  const [params] = useSearchParams()
  const jobId = params.get('jobId') || null
  const target = jobId && jobContext?.id === jobId ? jobContext.resumeId : null
  const ownerId = useUserStore((state) => state.currentUser?.id)

  useEffect(() => {
    if (!ownerId) return

    if (target) {
      useAtsStore.getState().setAdvancedToolOpen(false)
      useAtsStore.getState().setAdvancedToolResumeContext(null)
    }

    prepareOptimizeReport(ownerId, jobId, target ?? undefined)
  }, [jobId, target, ownerId])

  return (
    <PageLayout className='gap-5 sm:py-6'>
      <JobContextBar />
      <Header />
      {!selected && loading && <OptimizeReportSkeleton />}
      {selected && (
        <>
          <OptimizeDashboard />
          <section aria-label='对照修改' className='min-w-0 space-y-2'>
            <div className='flex flex-wrap items-center justify-between gap-x-3'>
              <h2 className='hidden text-lg font-semibold tracking-tight lg:block'>
                对照修改
              </h2>
              <div className='w-full min-w-0 lg:w-[37rem]'>
                <AdvancedTools />
              </div>
            </div>
            <IssueAnalysis key={[ownerId, selected, reportId].join(':')} />
          </section>
        </>
      )}
    </PageLayout>
  )
}

export default Optimize
