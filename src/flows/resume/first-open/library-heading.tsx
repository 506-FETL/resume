import type { ReactNode } from 'react'
import { PageTitle } from '@/components/layout/page-layout'

export function LibraryHeading({ children }: { children?: ReactNode }) {
  return (
    <header className='flex flex-wrap items-center gap-x-1.5 gap-y-2 max-[360px]:gap-x-0.5 sm:gap-x-2'>
      <PageTitle className='mr-auto max-[360px]:text-[22px]'>
        我的简历
      </PageTitle>
      {children}
    </header>
  )
}
