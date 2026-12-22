import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { isTrackerAccountScopeError } from '@/features/tracker/account-scope'
import type { JobApplication } from '@/features/tracker/types'
import { useDelayedBusy } from '@/hooks/use-delayed-busy'
import useTrackerStore from '../../../../store'
import { getTrackerConflictAction } from '../../../../store/conflict'
import { getTrackerErrorMessage } from '../../../../utils'

export function PositionEditor({
  job,
  onDone,
}: {
  job: JobApplication
  onDone: () => void
}) {
  const [value, setValue] = useState(job.position)
  const [saving, setSaving] = useState(false)
  const showBusy = useDelayedBusy(saving)
  const position = value.trim()

  const save = async () => {
    if (saving || !position) return
    if (position === job.position) return onDone()

    setSaving(true)

    try {
      await useTrackerStore.getState().saveJobFields(job.id, { position })
      onDone()
    } catch (error) {
      if (isTrackerAccountScopeError(error)) return

      toast.error('修改职位名称失败', {
        description: getTrackerErrorMessage(error),
        action: getTrackerConflictAction(error, onDone),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      className='flex min-w-0 items-center gap-1'
      aria-busy={saving}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return

        event.stopPropagation()
        event.preventDefault()

        if (!saving) onDone()
      }}
      onSubmit={(event) => {
        event.preventDefault()
        save()
      }}
    >
      <Input
        aria-label='职位名称'
        className='min-w-0 flex-1 text-lg font-semibold md:text-lg'
        value={value}
        onChange={(event) => setValue(event.target.value)}
        autoFocus
        onFocus={(event) => event.currentTarget.select()}
        readOnly={saving}
        required
      />
      <Button
        type='submit'
        variant='ghost'
        size='icon-sm'
        aria-label='保存职位名称'
        disabled={!position || saving}
      >
        {showBusy ? <Spinner aria-hidden /> : <Check aria-hidden />}
      </Button>
      <Button
        type='button'
        variant='ghost'
        size='icon-sm'
        aria-label='取消修改'
        disabled={saving}
        onClick={onDone}
      >
        <X aria-hidden />
      </Button>
    </form>
  )
}
