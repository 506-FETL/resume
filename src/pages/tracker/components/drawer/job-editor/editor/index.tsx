import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import useTrackerStore from '../../../../store'
import type { EditorModel } from '../types'
import { EditorLayout } from '../editor-layout'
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

  return (
    <div
      role='dialog'
      aria-label={title}
      aria-busy={model.submitting}
      onKeyDown={onKeyDown}
      className='h-full min-h-0 min-w-0 flex-1'
    >
      <EditorLayout
        heading={
          board && (
            <>
              <h2 className='text-[15px] font-semibold'>{title}</h2>
              <Button
                type='button'
                variant='ghost'
                size='icon-sm'
                aria-label={editing ? '关闭编辑' : '收起草稿'}
                onClick={editing ? model.handleCancel : model.closeAddDrawer}
                disabled={model.submitting}
                className='focus-visible:ring-inset'
              >
                <X aria-hidden className='size-[17px]' />
              </Button>
            </>
          )
        }
        identity={
          <>
            <JobMark model={model} />
            <JobFields model={model} />
          </>
        }
        stage={<JobStage model={model} />}
        actions={
          <>
            <CancelButton model={model} />
            <SubmitButton model={model} />
          </>
        }
        referral={
          referralId && (
            <p className='text-sm wrap-anywhere text-muted-foreground'>
              {editing
                ? `来自「${model.referralPosition || '原职位'}」的转岗或推荐。`
                : `由「${source || '原职位'}」转岗或推荐，原职位的流程将保留。`}
            </p>
          )
        }
      >
        <JobDescription model={model} />
        <JobInformation model={model} />
      </EditorLayout>
    </div>
  )
}
