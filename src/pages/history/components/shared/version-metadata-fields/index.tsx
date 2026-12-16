import type { VersionMetadataDraft } from '../../../types'
import dayjs from 'dayjs'
import { CalendarIcon, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ComponentProps } from 'react'
import { createDeferredComponent } from '@/components/deferred-content'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { CalendarSkeleton } from '@/components/loading-skeleton'
import { useHistoryMotion } from '../../../hooks/use-history-motion'
import { historyComponent } from '../../../utils/load-component'
import VersionJobPicker from '../version-job-picker'
import VersionTagInput from '../tag-input'

interface VersionMetadataFieldsProps {
  draft: VersionMetadataDraft
  onChange: (patch: Partial<VersionMetadataDraft>) => void
}

const Calendar = createDeferredComponent<
  ComponentProps<typeof import('@/components/ui/calendar').Calendar>
>(
  historyComponent(() => import('@/components/ui/calendar'), 'Calendar'),
  '投递日期',
  <CalendarSkeleton />,
  { wrapFallback: false },
)

export default function VersionMetadataFields({
  draft,
  onChange,
}: VersionMetadataFieldsProps) {
  const { surfaceProps } = useHistoryMotion()

  return (
    <FieldGroup
      {...surfaceProps}
      className={`${surfaceProps.className} gap-5 [&_[data-slot=field]]:gap-2`}
    >
      <div className='grid gap-4 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]'>
        <Field>
          <FieldLabel htmlFor='version-name'>版本名称</FieldLabel>
          <Input
            id='version-name'
            autoFocus={window.matchMedia('(pointer:fine)').matches}
            value={draft.versionName}
            placeholder='留空则使用版本号'
            maxLength={60}
            onChange={(event) => onChange({ versionName: event.target.value })}
          />
        </Field>

        <Field>
          <FieldLabel htmlFor='milestone-name'>重点标记</FieldLabel>
          <Input
            id='milestone-name'
            value={draft.milestoneName}
            placeholder='如春招终稿'
            maxLength={40}
            onChange={(event) =>
              onChange({ milestoneName: event.target.value })
            }
          />
        </Field>
      </div>

      <Field>
        <div className='flex items-center justify-between'>
          <FieldLabel htmlFor='version-description'>版本说明</FieldLabel>
          <span className='text-xs text-muted-foreground tabular-nums'>
            {draft.description.length}/240
          </span>
        </div>
        <Textarea
          id='version-description'
          value={draft.description}
          placeholder='记录这次改动'
          rows={3}
          maxLength={240}
          onChange={(event) => onChange({ description: event.target.value })}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor='version-tags'>标签</FieldLabel>
        <VersionTagInput
          value={draft.tags}
          onChange={(tags) => onChange({ tags })}
        />
      </Field>

      <div className='grid gap-4 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]'>
        <VersionJobPicker
          value={draft.companyId}
          onChange={(companyId) => onChange({ companyId })}
        />
        <Field>
          <FieldLabel htmlFor='version-date'>投递日期</FieldLabel>
          <div className='flex items-center gap-2'>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  id='version-date'
                  type='button'
                  variant='outline'
                  className='flex-1 justify-start font-normal'
                >
                  <CalendarIcon data-icon='inline-start' />
                  {draft.submittedAt ? draft.submittedAt : '选择日期'}
                </Button>
              </PopoverTrigger>
              <PopoverContent
                {...surfaceProps}
                align='start'
                className={`${surfaceProps.className} history-popup-motion w-auto p-0`}
              >
                <Calendar
                  mode='single'
                  captionLayout='dropdown'
                  selected={
                    draft.submittedAt
                      ? dayjs(draft.submittedAt).toDate()
                      : undefined
                  }
                  disabled={(date) => date > new Date()}
                  onSelect={(date) =>
                    onChange({
                      submittedAt: date
                        ? dayjs(date).format('YYYY-MM-DD')
                        : null,
                    })
                  }
                />
              </PopoverContent>
            </Popover>
            {draft.submittedAt && (
              <Button
                variant='ghost'
                size='icon-sm'
                type='button'
                aria-label='清除投递日期'
                onClick={() => onChange({ submittedAt: null })}
              >
                <X className='size-3.5' />
              </Button>
            )}
          </div>
        </Field>
      </div>
    </FieldGroup>
  )
}

export { VersionMetadataFields }
