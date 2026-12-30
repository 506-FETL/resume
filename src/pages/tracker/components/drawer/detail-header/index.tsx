import { useRef, useState, type ReactNode } from 'react'
import { Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { JobApplication } from '@/modules/tracker/contracts/jobs'
import { cn } from '@/lib/utils'
import useTrackerStore from '../../../store'
import { CompanyBrand } from '../../company-brand'
import { FocusButton } from '../../focus-button'
import { CompanyDetails } from '../company-details'
import type { useJobDrawer } from '../use-job-drawer'
import { PositionEditor } from './position-editor'

interface Props {
  job: JobApplication
  board: boolean
  actions: ReactNode
  stageMenu: ReactNode
  startEditing: ReturnType<typeof useJobDrawer>['startEditing']
}

export function DetailHeader({
  job,
  board,
  actions,
  stageMenu,
  startEditing,
}: Props) {
  const source = useTrackerStore((state) => state.selectedJob?.source)
  const [renaming, setRenaming] = useState(false)
  const editTriggerRef = useRef<HTMLButtonElement>(null)

  const finishRename = () => {
    setRenaming(false)
    editTriggerRef.current?.focus({ preventScroll: true })
  }

  return (
    <header className='flex min-w-0 flex-col gap-2.5 bg-background @min-[43rem]/detail:flex-row @min-[43rem]/detail:items-center @min-[43rem]/detail:gap-4'>
      <div className='flex min-h-[62px] min-w-0 flex-1 items-center gap-[15px]'>
        <CompanyBrand
          job={job}
          className='size-[35px] shrink-0 rounded-lg @min-[43rem]/detail:size-[43px] [@media(pointer:coarse)]:size-11'
        />
        <div className='min-w-0 flex-1'>
          {renaming ? (
            <PositionEditor job={job} onDone={finishRename} />
          ) : (
            <h2 className='text-[21px] leading-8 font-semibold tracking-[-0.5px] wrap-anywhere @min-[43rem]/detail:text-2xl'>
              {job.position}
            </h2>
          )}
          <div className='mt-[5px] flex flex-wrap items-center gap-x-[9px] gap-y-1 text-[13px] leading-[19px] text-muted-foreground'>
            <CompanyDetails key={job.id} job={job} asName />
            {job.location && (
              <span className='inline-flex min-w-0 items-center gap-[9px] wrap-anywhere before:h-3 before:shrink-0 before:border-l'>
                {job.location}
              </span>
            )}
            {Object.entries({ batch: job.recruitment_batch, source }).map(
              ([key, item]) =>
                item && (
                  <span
                    key={key}
                    className='inline-flex min-w-0 items-center gap-3 wrap-anywhere'
                  >
                    <span aria-hidden>·</span>
                    {item}
                  </span>
                ),
            )}
          </div>
        </div>
      </div>
      <div
        className={cn(
          'flex flex-wrap items-center gap-1.5',
          board && 'gap-[9px]',
        )}
      >
        {board && stageMenu}
        <FocusButton
          job={job}
          className={cn(
            'aria-[pressed=false]:text-foreground @min-[43rem]/detail:h-9 @min-[43rem]/detail:w-[30px]',
            board && 'ml-auto',
          )}
        />
        <Button
          data-tracker-edit={board ? undefined : 'main'}
          ref={editTriggerRef}
          variant={board ? 'ghost' : 'outline'}
          size='sm'
          className='gap-1.5 text-[13px] @min-[43rem]/detail:h-9 @min-[43rem]/detail:gap-[7px] @min-[43rem]/detail:text-sm [@media(pointer:coarse)]:min-h-11'
          aria-label={board ? '修改职位名称' : '编辑职位信息'}
          onClick={() => (board ? setRenaming(true) : startEditing())}
        >
          <Pencil aria-hidden className='size-3.5 @min-[43rem]/detail:size-4' />
          编辑
        </Button>
        {!board && stageMenu}
        {!board && actions}
      </div>
    </header>
  )
}
