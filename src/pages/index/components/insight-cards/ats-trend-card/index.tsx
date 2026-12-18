import { createDeferredComponent } from '@/components/deferred-content'
import { DashboardChartSkeleton } from '@/components/page-skeletons/dashboard'
import { AnimatedContent } from '@/components/motion/animated-content'
import { Button } from '@/components/ui/button'
import { ArrowRight, FileSearch } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import type { AtsTrendPoint } from '../../../insights'
import { ChartEmpty } from '../chart-empty/index'
import { ChartViewport } from '../chart-viewport'

const AtsTrendChart = createDeferredComponent(
  () => import('../ats-trend-chart'),
  'ATS 分数趋势',
  <DashboardChartSkeleton />,
  { wrapFallback: false, revealOnLoad: true },
)

export function AtsTrendCard({
  trend,
  loading,
  unavailable,
}: {
  trend: AtsTrendPoint[]
  loading: boolean
  unavailable: boolean
}) {
  const navigate = useNavigate()
  // 至少两次检测才绘制趋势，单次检测展示分数与时间摘要。
  const hasData = trend.length > 0

  return (
    <div className='min-w-0 pt-3'>
      <AnimatedContent
        animationKey={
          unavailable
            ? 'error'
            : loading
              ? 'loading'
              : trend.length > 1
                ? 'ready'
                : hasData
                  ? 'summary'
                  : 'empty'
        }
      >
        {unavailable ? (
          <p className='py-2 text-sm text-muted-foreground'>
            暂时无法读取检测趋势
          </p>
        ) : loading ? (
          <DashboardChartSkeleton />
        ) : trend.length === 1 ? (
          <div className='flex flex-col items-center gap-2 py-6'>
            <span className='text-3xl font-semibold tabular-nums'>
              {trend[0].score}
              <span className='ml-1 text-xs font-normal text-muted-foreground'>
                分
              </span>
            </span>
            <span className='text-xs text-muted-foreground'>
              {trend[0].fullLabel} · 再次检测后可查看趋势
            </span>
            <Button
              variant='outline'
              size='sm'
              className='mt-2'
              onClick={() => navigate('/optimize')}
            >
              检测简历
              <ArrowRight aria-hidden />
            </Button>
          </div>
        ) : hasData ? (
          <ChartViewport>
            <AtsTrendChart trend={trend} />
          </ChartViewport>
        ) : (
          <ChartEmpty
            icon={<FileSearch className='size-4' aria-hidden />}
            title='暂无检测记录'
          >
            <Button
              variant='outline'
              size='sm'
              onClick={() => navigate('/optimize')}
            >
              检测简历
              <ArrowRight aria-hidden />
            </Button>
          </ChartEmpty>
        )}
      </AnimatedContent>
    </div>
  )
}
