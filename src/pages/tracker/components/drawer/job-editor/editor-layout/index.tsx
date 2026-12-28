import type { ReactNode } from 'react'
import { DrawerFooter } from '@/components/ui/drawer'
import { TRACKER_PANEL_INSET } from '@/flows/tracker/layout'
import { cn } from '@/lib/utils'

export function MobileEditorLayout({
  children,
  actions,
}: {
  children: ReactNode
  actions: ReactNode
}) {
  return (
    <>
      <div className='min-h-0 flex-1 scroll-py-4 overflow-y-auto p-4'>
        {children}
      </div>
      <DrawerFooter className='grid grid-cols-2 gap-3 border-t bg-background pt-3 pb-[max(env(safe-area-inset-bottom),1rem)]'>
        {actions}
      </DrawerFooter>
    </>
  )
}

export function EditorLayout({
  heading,
  identity,
  stage,
  actions,
  referral,
  children,
}: {
  heading?: ReactNode
  identity: ReactNode
  stage: ReactNode
  actions: ReactNode
  referral?: ReactNode
  children: ReactNode
}) {
  return (
    <div className='@container/detail flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-background'>
      <div className={cn('flex min-h-0 flex-1 flex-col', TRACKER_PANEL_INSET)}>
        {heading && (
          <header className='mb-5 flex h-9 shrink-0 items-center justify-between'>
            {heading}
          </header>
        )}
        <div className='scrollbar-thin-subtle -ml-1 min-h-0 flex-1 scroll-py-4 overflow-y-auto overscroll-contain pl-1 pb-6'>
          <div className='flex flex-col gap-3 border-b pb-4 @min-[43rem]/detail:gap-4 @min-[43rem]/detail:pb-6'>
            <div className='flex min-w-0 flex-col gap-3 @min-[43rem]/detail:flex-row @min-[43rem]/detail:items-center @min-[43rem]/detail:gap-5'>
              <div className='flex min-h-[62px] min-w-0 flex-1 items-center gap-[15px]'>
                {identity}
              </div>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                {stage}
                {!heading && (
                  <div className='flex items-center gap-2'>{actions}</div>
                )}
              </div>
            </div>
            {referral}
          </div>
          <div className='mt-4 grid min-w-0 grid-cols-1 gap-3 @min-[43rem]/detail:mt-6 @min-[43rem]/detail:grid-cols-[minmax(0,1fr)_minmax(240px,31%)] @min-[43rem]/detail:gap-7'>
            {children}
          </div>
        </div>
        {heading && (
          <footer className='flex shrink-0 items-center justify-end gap-2 border-t py-3'>
            {actions}
          </footer>
        )}
      </div>
    </div>
  )
}
