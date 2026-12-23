import { SHARE_LABEL_LIMIT } from '@/modules/share/contracts/management'
import { useId } from 'react'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import DateField from '../quick-dialog/date-field'

interface LinkFieldsProps {
  label: string
  expiresAt?: Date
  onLabelChange: (label: string) => void
  onExpiryChange: (value: Date | undefined) => void
  disabled: boolean
}

export default function LinkFields({
  label,
  expiresAt,
  onLabelChange,
  onExpiryChange,
  disabled,
}: LinkFieldsProps) {
  const id = useId()

  return (
    <FieldGroup className='grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2'>
      <Field className='min-w-0 gap-2'>
        <FieldLabel htmlFor={id}>链接名称</FieldLabel>
        <Input
          id={id}
          value={label}
          onChange={(event) => onLabelChange(event.target.value)}
          placeholder='选填'
          maxLength={SHARE_LABEL_LIMIT}
          disabled={disabled}
        />
      </Field>
      <Field className='min-w-0 gap-2'>
        <FieldLabel>有效期</FieldLabel>
        <DateField
          value={expiresAt}
          onChange={onExpiryChange}
          disabled={disabled}
        />
      </Field>
    </FieldGroup>
  )
}
