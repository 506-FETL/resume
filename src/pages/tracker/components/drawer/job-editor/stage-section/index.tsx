import { ListTree } from 'lucide-react'
import { cn } from '@/lib/utils'
import ResourcePicker from '../../resource-picker'
import type { EditorModel } from '../types'
import { Field, FieldLabel } from '@/components/ui/field'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  ACTIVE_APPLICATION_STAGES,
  APPLICATION_STATUS_CONFIG,
  TERMINAL_APPLICATION_STATUSES,
} from '../../../../const'

export function StageSection({ model }: { model: EditorModel }) {
  const {
    formData,
    handleChange: onChange,
    handleResumeChange: onResumeChange,
  } = model

  return (
    <div
      className={cn(
        'grid min-w-0 gap-4',
        model.mode === 'add' && 'sm:grid-cols-2',
      )}
    >
      {model.mode === 'add' && (
        <Field>
          <FieldLabel htmlFor='status' className='items-center'>
            申请状态{' '}
            <span aria-hidden className='text-destructive'>
              *
            </span>
          </FieldLabel>
          <Select
            value={formData.status}
            onValueChange={(v) => onChange('status', v)}
          >
            <SelectTrigger
              leadingIcon={<ListTree />}
              className='w-full'
              id='status'
              aria-required
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {[
                  ...ACTIVE_APPLICATION_STAGES,
                  ...TERMINAL_APPLICATION_STATUSES,
                ].map((s) => (
                  <SelectItem key={s} value={s}>
                    {APPLICATION_STATUS_CONFIG[s].label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      )}
      <Field>
        <FieldLabel htmlFor='resume-id'>准备中的简历</FieldLabel>
        <ResourcePicker
          id='resume-id'
          value={formData.resume_id || ''}
          label={formData.resumeLabel}
          onChange={(option) => onResumeChange(option.value, option.label)}
        />
      </Field>
    </div>
  )
}
