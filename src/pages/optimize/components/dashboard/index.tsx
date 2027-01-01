import AnimatedContent from '@/components/motion/animated-content'
import { OptimizeSummarySkeleton } from '@/app/page-skeletons/optimize'
import { useAtsReport } from '../../store'
import OverviewSummaryCard from './overview-summary-card'

export default function OptimizeDashboard() {
  const { report, loading } = useAtsReport()
  const reportId = report?.id

  if (reportId == null && !loading) return null

  return (
    <AnimatedContent
      animationKey={reportId == null ? 'loading' : 'report'}
      className='min-w-0'
    >
      {reportId == null ? (
        <OptimizeSummarySkeleton />
      ) : (
        <OverviewSummaryCard key={reportId} />
      )}
    </AnimatedContent>
  )
}
