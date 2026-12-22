import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'

const symbols = {
  edit: (
    <>
      <path
        d='M15 4H5a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5'
        fill='var(--background)'
      />
      <path d='M7 9h5m-5 4h3m-3 7h3' />
      <path
        d='M13 15 22 6a1.8 1.8 0 0 1 2.5 0l.5.5a1.8 1.8 0 0 1 0 2.5l-9 9-4 1Z'
        fill='currentColor'
      />
      <path d='m19.5 8.5 3 3' />
    </>
  ),
  layout: (
    <>
      <rect
        x='3'
        y='4'
        width='22'
        height='20'
        rx='3'
        fill='var(--background)'
      />
      <path d='M3 10h22M11 10v14' />
      <rect
        x='6'
        y='13'
        width='2'
        height='8'
        rx='1'
        stroke='none'
        fill='var(--foreground)'
        opacity='.35'
      />
      <rect x='14' y='13' width='8' height='8' rx='1.5' fill='currentColor' />
    </>
  ),
  checks: (
    <>
      <rect
        x='4'
        y='4'
        width='16'
        height='20'
        rx='2.5'
        fill='var(--background)'
      />
      <rect
        x='8'
        y='2'
        width='8'
        height='4'
        rx='1.5'
        fill='var(--background)'
      />
      <path d='M8 11h8m-8 4h3m-3 4h2' />
      <circle cx='19' cy='19' r='6.5' fill='currentColor' />
      <path d='m16 19 2 2 4-4' />
    </>
  ),
}

export function ModeIcon({
  name,
  active,
}: {
  name: keyof typeof symbols
  active: boolean
}) {
  const reduced = useReducedMotion()

  return (
    <svg
      aria-hidden
      viewBox='0 0 28 28'
      stroke='var(--foreground)'
      strokeLinecap='round'
      strokeLinejoin='round'
      strokeWidth='1.8'
      fill='none'
      className={cn(
        'size-5',
        active
          ? 'text-[#ffc64d] dark:text-amber-700'
          : 'text-muted-foreground/20 opacity-60',
        !reduced &&
          'transition-[rotate,opacity,color] duration-(--ui-motion-fast) ease-(--ui-motion-enter-ease)',
        active && name === 'edit' && '-rotate-6',
      )}
    >
      {symbols[name]}
    </svg>
  )
}
