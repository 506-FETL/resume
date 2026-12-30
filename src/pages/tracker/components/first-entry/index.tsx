import type { ReactNode } from 'react'

export function FirstEntry({ children }: { children: ReactNode }) {
  return (
    <div className='scrollbar-thin-subtle min-h-0 min-w-0 flex-1 overflow-y-auto'>
      <section
        aria-labelledby='first-job-title'
        className='mx-auto w-full max-w-md px-1 pt-4 pb-8 @min-[720px]/tracker:pt-[8vh] [@media(max-height:580px)]:pt-1'
      >
        <h2
          id='first-job-title'
          className='mb-6 text-xl leading-snug font-semibold tracking-tight @min-[720px]/tracker:text-2xl'
        >
          记录第一份意向职位
        </h2>
        <div className='space-y-5'>{children}</div>
      </section>
    </div>
  )
}
