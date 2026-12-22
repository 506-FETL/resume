import type { ReactElement, ReactNode } from 'react'
import type { AccountPage } from '@/routes/account/pages'
import stationery from './stationery.svg?url'

export function WorkspaceIntro({
  title,
  illustration,
  children,
}: {
  title: ReactNode
  illustration: AccountPage['illustration'] | ReactElement
  children: ReactNode
}) {
  return (
    <div className='@container w-full'>
      <section className='mx-auto flex w-full max-w-[30rem] flex-col-reverse items-center justify-center gap-4 text-center @xl:flex-row @xl:gap-14 @xl:text-left'>
        <div className='min-w-0 max-w-[21rem]'>
          {title}
          <div className='mt-5'>{children}</div>
        </div>
        <svg
          aria-hidden='true'
          viewBox='0 0 252 200'
          fill='none'
          stroke='#242522'
          strokeWidth={2.7}
          strokeLinejoin='round'
          strokeLinecap='round'
          className='w-44 shrink-0 text-foreground/75 @xl:w-52 [@media(max-height:660px)]:max-w-32 @max-xl:[@media(max-height:500px)]:hidden'
        >
          {typeof illustration === 'string' ? (
            <use href={`${stationery}#${illustration}`} />
          ) : (
            illustration
          )}
        </svg>
      </section>
    </div>
  )
}
