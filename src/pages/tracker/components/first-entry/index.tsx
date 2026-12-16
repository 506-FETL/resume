import type { ReactNode } from 'react'
import stationery from '@/components/workspace-intro/stationery.svg?url'

export function FirstEntry({ children }: { children: ReactNode }) {
  return (
    <div className='min-h-0 flex-1 overflow-y-auto'>
      <section
        aria-labelledby='first-job-title'
        className='mx-auto grid w-full max-w-md items-start gap-5 px-1 pt-4 pb-8 @min-[720px]/tracker:max-w-[50rem] @min-[720px]/tracker:grid-cols-[2fr_3fr] @min-[720px]/tracker:gap-16 @min-[720px]/tracker:pt-[9vh] [@media(max-height:580px)]:pt-1'
      >
        <div className='flex items-center gap-4 @min-[720px]/tracker:flex-col @min-[720px]/tracker:gap-5'>
          <svg
            aria-hidden
            viewBox='0 0 252 200'
            fill='none'
            stroke='#242522'
            strokeWidth={2.7}
            strokeLinejoin='round'
            strokeLinecap='round'
            className='w-20 shrink-0 text-foreground/75 @min-[720px]/tracker:w-52 [@media(max-height:500px)]:hidden'
          >
            <use href={stationery + '#tracker'} />
          </svg>
          <h2
            id='first-job-title'
            className='text-lg leading-snug font-semibold tracking-tight @min-[720px]/tracker:text-[24px]'
          >
            记录第一份意向职位
          </h2>
        </div>
        <div className='min-w-0 space-y-6'>{children}</div>
      </section>
    </div>
  )
}
