import { useId, useRef } from 'react'
import { motion, useInView } from 'motion/react'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { calculateRating } from '@/modules/optimization/domain/ats/rating'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'

export function AtsScoreDial({
  score,
  label,
  className,
}: {
  score: number | null
  label: string
  className?: string
}) {
  const ticksId = useId()
  const ref = useRef<HTMLDivElement>(null)
  const entered = useInView(ref, { once: true, amount: 0.35 })
  const reduced = useReducedMotion()

  const progress =
    entered || reduced ? Math.max(0, Math.min(100, score ?? 0)) : 0

  return (
    <div
      ref={ref}
      role={score !== null ? 'meter' : undefined}
      aria-label={score !== null ? label : undefined}
      aria-valuenow={score ?? undefined}
      aria-valuemin={score !== null ? 0 : undefined}
      aria-valuemax={score !== null ? 100 : undefined}
      className={cn(
        'relative grid size-14 shrink-0 place-items-center text-xl font-semibold tracking-[-0.045em] tabular-nums sm:size-20 sm:text-[1.75rem]',
        className,
      )}
    >
      <svg
        aria-hidden
        className='absolute inset-0 -rotate-90'
        viewBox='0 0 100 100'
        fill='none'
        strokeWidth='15'
      >
        <defs>
          <mask id={ticksId}>
            <circle
              cx='50'
              cy='50'
              r='42'
              pathLength='100'
              stroke='white'
              strokeDasharray='1.1 0.9'
            />
          </mask>
        </defs>
        <g mask={`url(#${ticksId})`}>
          <circle cx='50' cy='50' r='42' className='stroke-foreground/15' />
          {score !== null && (
            <motion.circle
              cx='50'
              cy='50'
              r='42'
              stroke='currentColor'
              initial={false}
              animate={{ pathLength: progress / 100 }}
              transition={{
                duration: reduced ? 0 : DURATION.slow * 3,
                ease: EASE.out,
              }}
              className={calculateRating(score)}
            />
          )}
        </g>
      </svg>
      <span className={score === 100 ? 'text-[0.86em]' : undefined}>
        {score ?? '—'}
      </span>
    </div>
  )
}
