import { useSearchParams } from 'react-router-dom'
import { useJobContextStore } from '@/modules/tracker/store/job-context'
import { JobContextBar } from '@/app/job-context/bar'
import { useEffect } from 'react'
import { PageLayout } from '@/components/layout/page-layout'
import AdvancedTools from './components/advanced-tools'
import IssueAnalysis from './components/analysis'
import OptimizeDashboard from './components/dashboard'
import Header from './components/header'
import {
  OptimizePageSkeleton,
  OptimizeReportSkeleton,
} from '@/app/page-skeletons/optimize'
import useAtsStore, { useAtsReport } from './store'
import useUserStore from '@/modules/identity/store'

function Optimize() {
  const selected = useAtsStore((s) => s.selectedResumeId)
  const jobContext = useJobContextStore((state) => state.context)
  const [params] = useSearchParams()
  const jobId = params.get('jobId') || null
  const target = jobId && jobContext?.id === jobId ? jobContext.resumeId : null
  const ownerId = useUserStore((state) => state.currentUser?.id)

  const selectingJobResume = !!target && !selected
  const { data, report, loading } = useAtsReport(!selectingJobResume)
  const reportId = report?.id

  useEffect(() => {
    if (!target) return

    const state = useAtsStore.getState()

    state.setAdvancedToolOpen(false)
    state.setSelectedResume(target, 'online')
  }, [target])

  useEffect(() => {
    if (!selected && !target && data?.report)
      useAtsStore.getState().selectReport(data)
  }, [selected, target, data])

  if (selectingJobResume) return <OptimizePageSkeleton />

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
