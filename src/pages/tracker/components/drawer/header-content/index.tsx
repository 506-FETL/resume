import type { ReactNode } from 'react'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import type { useJobDrawer } from '../use-job-drawer'
import { FocusButton } from '../../focus-button'
import { Pencil, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DrawerTitle } from '@/components/ui/drawer'
import { cn } from '@/lib/utils'
import { CompanyBrand } from '../../company-brand'
import DrawerMetaBar from '../meta-bar'

type Props = {
  selectedJob: JobApplication
  actionMenu: ReactNode
  stageMenu: ReactNode
} & Pick<
  ReturnType<typeof useJobDrawer>,
  'isMobile' | 'startEditing' | 'setCloseButtonRef' | 'handleOpenChange'
>

export function DrawerHeaderContent({
  selectedJob,
  actionMenu,
  isMobile,
  startEditing,
  stageMenu,
  setCloseButtonRef,
  handleOpenChange,
}: Props) {
  const titleBlock = (
    <div
      className={cn(
        'flex min-w-0 flex-1 items-center',
        isMobile ? 'gap-2.5' : 'gap-3',
      )}
    >
      <CompanyBrand job={selectedJob} className='size-11 shrink-0 rounded-lg' />
      <div className='flex min-w-0 flex-1 flex-col gap-1'>
        <DrawerTitle
          className={cn(
            'line-clamp-1 text-left leading-tight font-semibold tracking-tight',
            isMobile ? 'text-lg' : 'text-xl',
          )}
        >
          {selectedJob.position}
        </DrawerTitle>
        <div className='flex min-w-0 items-center gap-2 text-[13px]'>
          <span className='truncate font-medium'>{selectedJob.company}</span>
          {selectedJob.location && (
            <span className='truncate border-l pl-2 text-muted-foreground'>
              {selectedJob.location}
            </span>
          )}
        </div>
      </div>
    </div>
  )

  const desktopToolbar = (
    <div className='flex items-center gap-1.5'>
      <FocusButton job={selectedJob} />
      <Button
        variant='outline'
        size='sm'
        className='gap-1.5 text-[13px]'
        data-tracker-edit='main'
        aria-label='编辑信息'
        onClick={() => startEditing()}
      >
        <Pencil className='size-3.5' />
        编辑
      </Button>
      {stageMenu}
      {actionMenu}
    </div>
  )

  return (
    <div className='flex flex-col gap-2 md:gap-3'>
      <div className='flex items-center justify-between gap-3'>
        {titleBlock}
        <div className='flex shrink-0 items-center gap-1'>
          {!isMobile && desktopToolbar}
          <Button
            ref={setCloseButtonRef}
            variant='ghost'
            size='icon-sm'
            aria-label='关闭详情'
            onClick={() => handleOpenChange(false)}
          >
            <X className='size-4' />
          </Button>
        </div>
      </div>
      <DrawerMetaBar />
    </div>
  )
}
