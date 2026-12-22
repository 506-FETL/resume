import type { ReactNode } from 'react'

export function DetailColumns({
  children,
  aside,
}: {
  children: ReactNode
  aside: ReactNode
}) {
  return (
    <div className='grid min-w-0 grid-cols-1 gap-7 @min-[46rem]/detail:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] @min-[46rem]/detail:gap-8 @min-[54rem]/detail:gap-9'>
      <div className='min-w-0 space-y-8'>{children}</div>
      <div className='min-w-0 space-y-7 border-t pt-6 @min-[46rem]/detail:border-t-0 @min-[46rem]/detail:border-l @min-[46rem]/detail:pt-0 @min-[46rem]/detail:pl-7 @min-[54rem]/detail:pl-9'>
        {aside}
      </div>
    </div>
  )
}
