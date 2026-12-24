import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'

export default function MonthLabel({
  year,
  month,
}: {
  year: number
  month: number
}) {
  const reduced = useReducedMotion()

  return (
    <h2 className='top-0 z-10 [@media(min-height:501px)]:sticky flex items-center gap-2 bg-background py-2 text-sm font-semibold tabular-nums @min-[800px]/workspace:gap-3 @min-[800px]/workspace:py-3'>
      <svg
        aria-hidden
        viewBox='0 0 48 42'
        fill='none'
        stroke='currentColor'
        strokeWidth='1.7'
        strokeLinejoin='round'
        className='w-6 shrink-0 overflow-visible text-neutral-800 @min-[800px]/workspace:w-10'
      >
        <path
          d='M4 34V8a3 3 0 0 1 3-3h11l5 5h17a3 3 0 0 1 3 3v21z'
          fill='#efb447'
        />
        <g
          className={
            reduced
              ? undefined
              : 'transition-transform duration-(--ui-motion-base) ease-(--ui-motion-enter-ease) pointer-fine:group-hover/month:-translate-y-[3px]'
          }
        >
          <rect
            x='8'
            y='15'
            width='30'
            height='20'
            rx='1.5'
            fill='#e2e8f0'
            transform='rotate(-8 8 15)'
          />
          <rect
            x='10'
            y='13'
            width='29'
            height='21'
            rx='1.5'
            fill='#fff'
            transform='rotate(4 10 13)'
          />
        </g>
        <path
          d='M5.5 36 2 19h15l4 3h23l-3 14a2 2 0 0 1-2 1.5H8A2.5 2.5 0 0 1 5.5 36Z'
          fill='#ffca56'
        />
        <path d='M10 27h11' strokeLinecap='round' />
      </svg>
      <span className='flex items-baseline @min-[800px]/workspace:flex-col-reverse'>
        <span className='@min-[800px]/workspace:text-xs @min-[800px]/workspace:font-normal @min-[800px]/workspace:text-muted-foreground'>
          {year} 年
        </span>
        <span className='ml-1 @min-[800px]/workspace:ml-0 @min-[800px]/workspace:text-lg @min-[800px]/workspace:leading-6'>
          {month} 月
        </span>
      </span>
    </h2>
  )
}
