import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import useTrackerStore from '../../../../store'
import type { EditorModel } from '../types'
import { CancelButton, SubmitButton, JobStage } from '../job-controls'
import { JobDescription } from '../job-description'
import { JobFields, JobMark } from '../job-fields'
import { JobInformation } from '../job-information'
import { useEditorKeys } from '../use-editor-keys'

export function Editor({
  model,
  board,
}: {
  model: EditorModel
  board: boolean
}) {
  const onKeyDown = useEditorKeys(model)

  const editing = model.mode === 'edit'
  const title = editing ? '编辑职位' : '新增职位'
  const referralId = model.formData.referred_from_job_id

  const source = useTrackerStore(
    (state) =>
      referralId && state.jobs.find((job) => job.id === referralId)?.position,
  )

  const actions = (
    <>
      <CancelButton model={model} />
      <SubmitButton model={model} />
    </>
  )

  return (
    <div
      role='dialog'
      aria-label={title}
      aria-busy={model.submitting}
      onKeyDown={onKeyDown}
      className='@container/create flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background'
    >
      {board && (
        <header className='flex h-[62px] shrink-0 items-center justify-between pt-1 pr-[15px] pl-[27px]'>
          <h2 className='text-[15px] font-semibold'>{title}</h2>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={editing ? '关闭编辑' : '收起草稿'}
            onClick={editing ? model.handleCancel : model.closeAddDrawer}
            disabled={model.submitting}
          >
            <X aria-hidden className='size-[17px]' />
          </Button>
        </header>
      )}
      <div
        className={cn(
          'scrollbar-thin-subtle min-h-0 flex-1 scroll-py-4 overflow-y-auto overscroll-contain px-[27px] @max-[400px]/create:px-4',
          !board &&
            'pt-6 pb-8 @min-[760px]/create:px-10 @min-[880px]/create:px-16',
        )}
      >
        <div
          aria-hidden
          className='-mx-1 h-[89px] rounded-xl bg-[url(/tracker-art/create.svg)] bg-[length:100%_100%] bg-no-repeat @min-[760px]/create:-mx-4 @min-[880px]/create:-mx-8 @min-[760px]/create:h-[116px] @min-[760px]/create:rounded-2xl'
        />
        <div className='grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2 border-b pb-4 @min-[760px]/create:grid-cols-[auto_minmax(0,1fr)_auto] @min-[760px]/create:gap-x-3 @min-[760px]/create:pb-[31px] @min-[880px]/create:gap-x-[22px]'>
          <div className='-mt-[38px] ml-4 grid size-[73px] place-items-center rounded-[17px] border bg-background shadow-[0_4px_9px_#10182b0c] @min-[760px]/create:ml-0 @min-[880px]/create:-mt-[43px] @min-[880px]/create:size-[94px] @min-[880px]/create:rounded-[22px]'>
            <JobMark model={model} />
          </div>
          <div className='col-start-2 row-start-1 flex min-h-[52px] flex-wrap items-start justify-end gap-2 pt-[15px] @min-[760px]/create:col-start-3 @min-[760px]/create:pt-6'>
            <JobStage model={model} />
            {!board && (
              <div className='flex items-center gap-2.5 @min-[496px]/create:before:mr-1 @min-[496px]/create:before:h-5 @min-[496px]/create:before:w-px @min-[496px]/create:before:bg-border'>
                {actions}
              </div>
            )}
          </div>
          <div className='col-span-full min-w-0 @min-[760px]/create:col-span-1 @min-[760px]/create:col-start-2 @min-[760px]/create:row-start-1 @min-[760px]/create:pt-4'>
            <JobFields model={model} />
          </div>
          {referralId && (
            <p className='col-span-full mt-2 text-sm text-muted-foreground'>
              {editing
                ? `来自「${model.referralPosition || '原职位'}」的转岗或推荐。`
                : `由「${source || '原职位'}」转岗或推荐，原职位的流程将保留。`}
            </p>
          )}
        </div>
        <div className='mt-[18px] grid min-w-0 grid-cols-1 @min-[760px]/create:mt-[30px] @min-[760px]/create:grid-cols-[minmax(0,1fr)_minmax(245px,33.5%)] @min-[760px]/create:gap-9'>
          <JobDescription model={model} />
          <JobInformation model={model} />
        </div>
      </div>
      {board && (
        <footer className='flex h-[77px] shrink-0 items-center justify-end gap-[14px] border-t px-7'>
          {actions}
        </footer>
      )}
    </div>
  )
}
