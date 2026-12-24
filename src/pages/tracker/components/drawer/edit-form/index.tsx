import type { JobApplication, ViewMode } from '@/modules/tracker/contracts/jobs'
import { Button } from '@/components/ui/button'
import { DrawerFooter } from '@/components/ui/drawer'
import { Spinner } from '@/components/ui/spinner'
import { useDelayedBusy } from '@/hooks/timing/use-delayed-busy'
import useTrackerStore from '../../../store'
import { Editor } from '../job-editor/editor'
import { StackedForm } from '../job-editor/stacked-form'
import { useEditJob } from './use-edit-job'

type Props = {
  embedded?: ViewMode
  onCancel: () => void
}

function EditForm({
  job,
  embedded,
  onCancel,
}: Props & { job: JobApplication }) {
  const model = useEditJob(job, onCancel)
  const busy = useDelayedBusy(model.submitting)

  if (embedded) return <Editor model={model} board={embedded === 'board'} />

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <div className='min-h-0 flex-1 scroll-py-4 overflow-y-auto px-4 py-5'>
        <fieldset disabled={model.submitting} className='min-w-0'>
          <StackedForm model={model} />
        </fieldset>
      </div>
      <DrawerFooter className='grid grid-cols-2 gap-3 border-t bg-background pt-3 pb-[max(env(safe-area-inset-bottom),1rem)]'>
        <Button
          variant='outline'
          className='h-11'
          onClick={model.handleCancel}
          disabled={model.submitting}
        >
          取消
        </Button>
        <Button
          className='h-11'
          onClick={model.handleSubmit}
          aria-busy={model.submitting}
          disabled={
            model.submitting ||
            model.extracting ||
            !model.formData.tracker_company_id ||
            !model.formData.position.trim()
          }
        >
          {busy && <Spinner aria-hidden />}
          保存
        </Button>
      </DrawerFooter>
    </div>
  )
}

export default function DrawerEditForm(props: Props) {
  const job = useTrackerStore((state) => state.selectedJob)

  return job && <EditForm key={job.id} job={job} {...props} />
}
