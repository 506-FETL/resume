import { createDeferredComponent } from '@/components/deferred-content'
import { DashboardChartSkeleton } from '@/components/page-skeletons/dashboard'
import { AnimatedContent } from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import { BriefcaseBusiness, Plus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import type { FunnelStage } from '../../../insights'
import { ChartEmpty } from '../chart-empty/index'
import { ChartViewport } from '../chart-viewport'

const FunnelChart = createDeferredComponent(
  () => import('../funnel-chart'),
  '岗位分布',
  <DashboardChartSkeleton />,
  { wrapFallback: false, revealOnLoad: true },
)

export function FunnelCard({
  funnel,
  loading,
  unavailable,
}: {
  funnel: FunnelStage[]
  loading: boolean
  unavailable: boolean
}) {
  const navigate = useNavigate()
  const hasData = funnel.some((stage) => stage.count > 0)

  return (
    <div className='min-w-0 pt-3'>
      <AnimatedContent
        animationKey={
          unavailable
            ? 'error'
            : loading
              ? 'loading'
              : hasData
                ? 'ready'
                : 'empty'
        }
      >
        {unavailable ? (
          <p className='py-2 text-sm text-muted-foreground'>
            暂时无法读取岗位分布
          </p>
        ) : loading ? (
          <DashboardChartSkeleton />
        ) : hasData ? (
          <ChartViewport>
            <FunnelChart funnel={funnel} />
          </ChartViewport>
        ) : (
          <ChartEmpty
            icon={<BriefcaseBusiness className='size-4' aria-hidden />}
            title='暂无在办岗位'
          >
            <Button
              variant='outline'
              size='sm'
              onClick={() => navigate('/tracker')}
            >
              <Plus aria-hidden />
              打开求职看板
            </Button>
          </ChartEmpty>
        )}
      </AnimatedContent>
    </div>
  )
}
