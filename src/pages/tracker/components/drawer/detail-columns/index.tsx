import type { ReactNode } from 'react'

export function DetailColumns({
  children,
  aside,
}: {
  children: ReactNode
  aside: ReactNode
}) {
  return (
    <div className='grid min-w-0 grid-cols-1 gap-6 @min-[46rem]/detail:grid-cols-[minmax(0,1fr)_clamp(216px,27.5%,288px)] @min-[46rem]/detail:gap-[30px]'>
      <div className='min-w-0 space-y-[var(--tracker-section-gap,18px)] @min-[43rem]/detail:space-y-[21px]'>
        {children}
      </div>
      <div className='min-w-0 space-y-5 divide-y border-t pt-5 *:not-last:pb-5 @min-[46rem]/detail:border-t-0 @min-[46rem]/detail:border-l @min-[46rem]/detail:pt-0 @min-[46rem]/detail:pl-6'>
        {aside}
      </div>
    </div>
  )
}
