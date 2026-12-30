import { Building2, Pencil } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { getAddDraft } from '@/store/tracker/add-draft'
import useTrackerStore from '../../../store'
import { CompanyLogo } from '../../company-logo'

export function DraftRow() {
  const { open, visible, logo, position, company, location } = useTrackerStore(
    useShallow((state) => {
      const draft = getAddDraft(state)

      return {
        open: state.addDrawerOpen,
        visible:
          !state.quickAdd &&
          !state.isSelectMode &&
          (state.addDrawerOpen || Boolean(draft)),
        logo: draft?.company_logo || null,
        position: draft?.position.trim() || '新职位',
        company: draft?.company.trim() || '',
        location: draft?.location.trim(),
      }
    }),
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
        'mt-3 flex h-[73px] w-full min-w-0 justify-start gap-3 rounded-[9px] border-0 px-3 text-left',
        open && 'bg-muted',
      )}
      onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true })

        if (open) document.getElementById('add-position')?.focus()
        else useTrackerStore.getState().openAddDrawer()
      }}
    >
      <span className='grid size-[26px] shrink-0 place-items-center rounded-md'>
        {company ? (
          <CompanyLogo
            company={company}
            logo={logo}
            icon={Building2}
            imgClassName='size-full rounded-[inherit]'
            letterClassName='text-[13px]'
          />
        ) : (
          <Building2 aria-hidden className='size-5 text-muted-foreground' />
        )}
      </span>
      <span className='min-w-0 flex-1'>
        <span className='block truncate text-[15px] leading-[22px] font-semibold'>
          {position}
        </span>
        <span className='mt-[5px] block truncate text-[13px] leading-[19px] font-normal text-muted-foreground'>
          {company || '未填写公司'}
          {location && ' · ' + location}
        </span>
      </span>
      <span className='inline-flex items-center gap-1 text-xs text-muted-foreground'>
        <Pencil className='size-3.5' />
        草稿
      </span>
    </Button>
  )
}
