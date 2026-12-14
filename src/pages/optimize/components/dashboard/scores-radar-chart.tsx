import type { Scores, ScoreKey } from '../../types'
import type { ComponentProps } from 'react'
import { createDeferredComponent } from '@/components/deferred-content'
import { useInView } from 'motion/react'
import { useRef, useMemo } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { SCORE_LABELS } from '../../const'

const RadarPlot = createDeferredComponent<
  ComponentProps<typeof import('./radar-plot').default>
>(
  () => import('./radar-plot'),
  '评分图表',
  <Skeleton className='h-full w-full' />,
  { wrapFallback: false },
)

export default function ScoresRadarChart({ scores }: { scores: Scores }) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const visible = useInView(viewportRef, { once: true, margin: '150px 0px' })

  const chartData = useMemo(() => {
    return (Object.keys(SCORE_LABELS) as ScoreKey[]).flatMap((key) => {
      const value = scores[key]

      if (!value || value.max <= 0) return []

      return [
        {
          category: key,
          score: Math.round((value.score / value.max) * 100),
          raw: value.score,
          max: value.max,
          rationale: value.rationale,
        },
      ]
    })
  }, [scores])

  if (chartData.length !== 5) return null

  return (
    <div ref={viewportRef} className='min-w-0'>
      <h3 className='text-sm font-medium'>五维评分</h3>
      <div className='mx-auto aspect-[1.25] w-full max-w-80'>
        {visible && <RadarPlot chartData={chartData} />}
      </div>
    </div>
  )
}
