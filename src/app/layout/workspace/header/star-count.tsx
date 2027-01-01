import { StarIcon } from 'lucide-react'
import { useRef, useState } from 'react'
import { SlidingNumber } from '@/components/animate-ui/primitives/texts/sliding-number'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'

export default function StarCount({ stars }: { stars: number }) {
  const reduced = useReducedMotion()
  const iconRef = useRef<HTMLSpanElement>(null)
  const [current, setCurrent] = useState(reduced ? stars : 0)
  const value = reduced ? stars : current
  const fill = stars ? Math.min(100, (value / stars) * 100) : 0

  // 滚动数字已在各位稳定后只通知一次。
  function pulse() {
    if (!stars) return

    iconRef.current?.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.22)', offset: 0.4 },
        { transform: 'scale(1)' },
      ],
      {
        duration: DURATION.slow * 1000,
        easing: `cubic-bezier(${EASE.out.join(',')})`,
      },
    )
  }

  return (
    <div aria-hidden className='flex items-center gap-1.5'>
      <span
        ref={iconRef}
        data-slot='github-stars-icon'
        data-complete={value === stars}
        className='relative inline-flex shrink-0'
      >
        <StarIcon className='size-3.5' />
        <StarIcon
          className='absolute inset-0 size-3.5 fill-amber-500 text-amber-500'
          style={{ clipPath: `inset(${100 - fill}% 0 0 0)` }}
        />
      </span>
      {reduced ? (
        <span className='font-medium tabular-nums'>{stars}</span>
      ) : (
        <SlidingNumber
          className='font-medium tabular-nums'
          number={stars}
          fromNumber={0}
          initiallyStable={current === stars}
          padStart
          onNumberChange={setCurrent}
          onValueAnimationComplete={pulse}
        />
      )}
    </div>
  )
}
