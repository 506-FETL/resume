import type { ReactNode } from 'react'
import { PageHeader, PageLayout } from '@/components/layout/page-layout'

export function ProfileLayout({
  children,
  loading = false,
}: {
  children: ReactNode
  loading?: boolean
}) {
  return (
    <PageLayout
      aria-busy={loading}
      aria-label={loading ? '正在加载个人信息' : undefined}
      className='@container/profile max-w-[1024px] gap-5 sm:gap-8'
    >
      <div className='mx-auto w-full max-w-xl @min-[780px]/profile:max-w-none'>
        <PageHeader title='个人信息' />
        <div className='mt-5 grid min-w-0 items-start gap-y-7 text-sm sm:mt-8 @min-[780px]/profile:grid-cols-[minmax(280px,31.5%)_minmax(0,1fr)] @min-[780px]/profile:gap-x-[6%] @min-[780px]/profile:gap-y-10 @min-[910px]/profile:gap-x-[8%]'>
          {children}
        </div>
      </div>
    </PageLayout>
  )
}

export function ProfileFolder({
  identity,
  dates,
}: {
  identity: ReactNode
  dates: ReactNode
}) {
  return (
    <section aria-label='个人资料' className='relative min-w-0 pt-9'>
      <svg
        aria-hidden='true'
        viewBox='0 0 312 67'
        preserveAspectRatio='none'
        className='absolute inset-x-px top-0 h-[67px] w-[calc(100%-2px)]'
      >
        <path
          d='M1 65V16Q1 2 15 2H103C115 2 117 17 130 17H297Q311 17 311 31V65'
          className='fill-[#ffcb55] stroke-[#ecaf2d] dark:fill-[#e5ae43] dark:stroke-[#edbf66]'
        />
        <path
          d='M8 42Q8 32 18 32L291 22Q304 22 304 35V57H8Z'
          className='fill-[#fff9e8] stroke-[#d4ad5a] dark:fill-stone-600 dark:stroke-stone-600'
        />
      </svg>
      <div className='relative rounded-[13px] border border-foreground/15 bg-card p-5 shadow-[0_6px_15px_#15131008,0_1px_3px_#1513100b] @min-[780px]/profile:px-6 @min-[780px]/profile:pt-9 @min-[780px]/profile:pb-6'>
        <svg
          aria-hidden='true'
          viewBox='0 0 28 66'
          fill='none'
          strokeWidth='2.2'
          strokeLinecap='round'
          className='pointer-events-none absolute -top-3.5 right-5 w-[23px] rotate-[8deg] stroke-neutral-400 drop-shadow-xs'
        >
          <path d='M2 16V12a11 11 0 0 1 22 0v34a8 8 0 0 1-16 0V19a5 5 0 0 1 10 0v24' />
        </svg>
        {identity}
        <dl className='mt-5 grid gap-2 border-t border-dashed pt-4 text-[13px] leading-5 tabular-nums @min-[780px]/profile:mt-6 @min-[780px]/profile:gap-3.5 @min-[780px]/profile:pt-5'>
          {dates}
        </dl>
      </div>
    </section>
  )
}

export function LoginSection({ children }: { children: ReactNode }) {
  return (
    <section
      aria-label='登录与安全'
      className='min-w-0 @min-[780px]/profile:pt-2'
    >
      <h2 className='mb-3 text-base leading-6 font-semibold sm:text-[17px]'>
        登录与安全
      </h2>
      <div className='[&>*+*]:border-t'>{children}</div>
    </section>
  )
}

export function LoginRow({
  label,
  children,
  action,
}: {
  label: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className='grid min-h-[60px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 py-2.5 @min-[510px]/profile:grid-cols-[5rem_minmax(0,1fr)_auto] @min-[910px]/profile:grid-cols-[6.75rem_minmax(0,1fr)_auto]'>
      <span className='text-xs text-muted-foreground @min-[510px]/profile:text-sm'>
        {label}
      </span>
      <div className='col-start-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 [overflow-wrap:anywhere] @min-[510px]/profile:col-start-2'>
        {children}
      </div>
      {action && (
        <div className='col-start-2 row-span-2 row-start-1 @min-[510px]/profile:col-start-3 @min-[510px]/profile:row-span-1'>
          {action}
        </div>
      )}
    </div>
  )
}

export function PreferencesLayout({ children }: { children: ReactNode }) {
  return (
    <fieldset className='min-w-0'>
      <legend className='mb-4 text-base leading-6 font-semibold sm:text-[17px] sm:mb-5'>
        外观偏好
      </legend>
      <div className='relative grid grid-cols-3 gap-(--theme-gap) [--theme-gap:12px] sm:[--theme-gap:18px]'>
        {children}
      </div>
    </fieldset>
  )
}
