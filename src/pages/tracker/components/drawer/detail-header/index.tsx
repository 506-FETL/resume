import { useRef, useState, type ReactNode } from 'react'
import { MapPin, Pencil } from 'lucide-react'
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
    <header className='contents'>
      <div
        aria-hidden
        className={cn(
          '-mx-1 h-[89px] rounded-xl bg-[url(/tracker-art/cover.svg)] bg-[length:100%_100%] bg-no-repeat',
          !board &&
            '@min-[43rem]/detail:-mx-8 @min-[43rem]/detail:h-[116px] @min-[43rem]/detail:rounded-2xl',
        )}
      />
      <div
        className={cn(
          'grid grid-cols-[auto_1fr] items-start gap-x-2',
          !board &&
            '@min-[43rem]/detail:grid-cols-[auto_1fr_auto] @min-[43rem]/detail:gap-x-5',
        )}
      >
        <div
          className={cn(
            '-mt-9 ml-4 grid size-[73px] place-items-center rounded-[17px] border bg-background shadow-[0_4px_9px_#10182b0c]',
            !board &&
              '@min-[43rem]/detail:-mt-11 @min-[43rem]/detail:ml-0 @min-[43rem]/detail:size-[94px] @min-[43rem]/detail:rounded-[21px]',
          )}
        >
          <CompanyBrand
            job={job}
            className={cn(
              'size-12 rounded-xl',
              !board &&
                '@min-[43rem]/detail:size-[60px] @min-[43rem]/detail:rounded-2xl',
            )}
          />
        </div>
        <div
          className={cn(
            'col-start-2 row-start-1 flex min-h-[52px] flex-wrap items-end justify-end gap-1 pb-px',
            !board &&
              '@min-[43rem]/detail:col-start-3 @min-[43rem]/detail:gap-2 @min-[43rem]/detail:pt-6',
          )}
        >
          <FocusButton job={job} />
          <Button
            data-tracker-edit={board ? undefined : 'main'}
            ref={editTriggerRef}
            variant='ghost'
            size='sm'
            className={cn(
              'h-9 w-8 p-0 text-muted-foreground',
              !board &&
                '@min-[52rem]/detail:w-auto @min-[52rem]/detail:border-border @min-[52rem]/detail:px-3 @min-[52rem]/detail:text-foreground',
            )}
            aria-label={board ? '修改职位名称' : '编辑职位信息'}
            onClick={() => (board ? setRenaming(true) : startEditing())}
          >
            <Pencil className='size-[17px]' />
            {!board && (
              <span className='hidden @min-[52rem]/detail:inline'>编辑</span>
            )}
          </Button>
          {stageMenu}
          {!board && actions}
        </div>
        <div
          className={cn(
            'col-span-full min-w-0 pt-0.5',
            !board &&
              '@min-[43rem]/detail:col-span-1 @min-[43rem]/detail:col-start-2 @min-[43rem]/detail:row-start-1 @min-[43rem]/detail:pt-[18px]',
          )}
        >
          {renaming ? (
            <PositionEditor job={job} onDone={finishRename} />
          ) : (
            <h2
              className={cn(
                'text-[23px] leading-[35px] font-semibold tracking-tight wrap-anywhere',
                !board &&
                  '@min-[43rem]/detail:text-[27px] @min-[43rem]/detail:leading-9',
              )}
            >
              {job.position}
            </h2>
          )}
          <div className='flex min-h-[34px] flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground'>
            <CompanyDetails key={job.id} job={job} asName />
            {job.location && (
              <span className='inline-flex min-w-0 max-w-full items-center gap-1.5 border-l pl-3 wrap-anywhere'>
                <MapPin className='size-4 shrink-0' />
                {job.location}
              </span>
            )}
            {Object.entries({ batch: job.recruitment_batch, source }).map(
              ([key, item]) =>
                item && (
                  <span
                    key={key}
                    className='inline-flex min-w-0 max-w-full items-center gap-3 wrap-anywhere before:size-1 before:shrink-0 before:rounded-full before:bg-muted-foreground/60'
                  >
                    {item}
                  </span>
                ),
            )}
          </div>
        </div>
      </div>
    </header>
  )
}
