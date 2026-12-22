import type { AdvancedToolKey } from '@/modules/optimization/ui/tools/types'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'

const details = {
  'job-description': (
    <>
      <path
        d='m17 27 13-14a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L22 32l-7 2z'
        fill='currentColor'
      />
      <path d='m17 27 5 5m5-16 5 5' />
    </>
  ),
  formatter: (
    <>
      <rect x='17' y='17' width='17' height='16' rx='4' fill='currentColor' />
      <path d='m21 25 3 3 6-7' />
    </>
  ),
  'ats-preview': (
    <>
      <path d='M5 13V7a2 2 0 0 1 2-2h5m13 0h5a2 2 0 0 1 2 2v6M5 26v6a2 2 0 0 0 2 2h5m13 0h5a2 2 0 0 0 2-2v-6' />
      <rect x='3' y='18' width='31' height='4' rx='2' fill='currentColor' />
    </>
  ),
}

export function ToolGlyph({
  tool,
  active,
}: {
  tool: AdvancedToolKey
  active: boolean
}) {
  const reduced = useReducedMotion()

  return (
    <svg
      aria-hidden='true'
      viewBox='0 0 40 40'
      fill='none'
      stroke='#292524'
      strokeWidth='1.85'
      strokeLinecap='round'
      strokeLinejoin='round'
      className={cn(
        'hidden md:block md:size-[22px] dark:brightness-90',
        active
          ? 'text-[#ffc64d]'
          : 'text-stone-300 opacity-70 group-hover/tab:opacity-100',
        !reduced &&
          'transition-[color,opacity,transform] duration-(--ui-motion-base) ease-(--ui-motion-enter-ease) group-hover/tab:-rotate-6',
      )}
    >
      <g
        transform={
          tool === 'ats-preview'
            ? 'translate(3 1) scale(.9)'
            : 'rotate(-5 16 20)'
        }
      >
        <path
          d='M9 5h12l7 7v18a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z'
          fill='#fffdf8'
        />
        <path d='M21 5v7h7' fill='#e7e5e4' />
        <path d='M12 13h5m-5 5h10m-10 5h6' strokeWidth='1.6' />
      </g>
      {details[tool]}
    </svg>
  )
}
