import { Building2, Pencil } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import useTrackerStore from '../../../store'
import { CompanyLogo } from '../../company-logo'

export function DraftRow() {
  const { open, visible, logo, position, company, location } = useTrackerStore(
    useShallow((state) => ({
      open: state.addDrawerOpen,
      visible:
        !state.quickAdd &&
        !state.isSelectMode &&
        (state.addDrawerOpen || Boolean(state.addDraft)),
      logo: state.addDraft?.company_logo || null,
      position: state.addDraft?.position.trim() || '新职位',
      company: state.addDraft?.company.trim() || '',
      location: state.addDraft?.location.trim(),
    })),
  )

  const buttonRef = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    if (visible && open)
      buttonRef.current?.scrollIntoView?.({
        block: 'nearest',
        behavior: 'instant',
      })
  }, [open, visible])

  if (!visible) return null

  return (
    <Button
      ref={buttonRef}
      type='button'
      variant='ghost'
      aria-current={open || undefined}
      className={cn(
        'mt-[15px] flex h-[78px] w-full min-w-0 justify-start gap-2.5 rounded-[13px] px-4 text-left',
        open &&
          'border-indigo-200 bg-[#efefff] hover:bg-indigo-100/65 dark:border-indigo-400/25 dark:bg-indigo-500/15',
      )}
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true })

        if (open) document.getElementById('add-position')?.focus()
        else useTrackerStore.getState().openAddDrawer()
      }}
    >
      <span className='grid size-9 shrink-0 place-items-center rounded-[9px] bg-background'>
        {company ? (
          <CompanyLogo
            company={company}
            logo={logo}
            icon={Building2}
            imgClassName='size-full rounded-[inherit]'
          />
        ) : (
          <img src='/tracker-art/pencil.svg' className='size-8' alt='' />
        )}
      </span>
      <span className='min-w-0 flex-1'>
        <span className='block truncate text-[15px] leading-6 font-semibold'>
          {position}
        </span>
        <span className='mt-1 block truncate text-sm font-normal text-muted-foreground'>
          {company || '未填写公司'}
          {location && ' · ' + location}
        </span>
      </span>
      <span className='inline-flex items-center gap-1 text-[13px] text-indigo-600 dark:text-indigo-300'>
        <Pencil className='size-3.5' />
        草稿
      </span>
    </Button>
  )
}
