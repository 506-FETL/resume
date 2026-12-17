import AnimatedContent from '@/components/motion/animated-content'
import { OptimizeSummarySkeleton } from '@/components/page-skeletons/optimize'
import useAtsStore from '../../store'
import OverviewSummaryCard from './overview-summary-card'

export default function OptimizeDashboard() {
  const reportId = useAtsStore((s) => s.currentAtsConfig?.id)
  const loading = useAtsStore((s) => s.loading)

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
