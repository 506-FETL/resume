import {
  Globe2,
  Mail,
  MessageCircle,
  MessageSquareText,
  Phone,
  Send,
} from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { Field, FieldLabel, FieldLegend, FieldSet } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { SHARE_PURPOSE_LABELS } from '@/modules/share/domain/purpose'
import type { SharePurpose } from '@/modules/share/contracts/share.types'
import { cn } from '@/lib/utils'

const choices = [
  { value: 'review', icon: MessageSquareText },
  { value: 'application', icon: Send },
  { value: 'showcase', icon: Globe2 },
] as const

export function PurposePicker({
  purpose,
  onPurposeChange,
  disabled,
}: {
  purpose: SharePurpose
  onPurposeChange: (purpose: SharePurpose) => void
  disabled: boolean
}) {
  const id = useId()
  const reduceMotion = useReducedMotion()

  return (
    <FieldSet disabled={disabled} className='min-w-0'>
      <FieldLegend variant='label' className='mb-2'>
        分享用途
      </FieldLegend>
      <div className='grid grid-cols-3 gap-1 rounded-lg bg-muted p-1'>
        {choices.map(({ value, icon: Icon }) => (
          <label
            key={value}
            className={cn(
              'flex min-h-9 cursor-pointer items-center justify-center gap-2 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground has-checked:bg-background has-checked:text-foreground has-checked:shadow-sm has-focus-visible:ring-2 has-focus-visible:ring-ring has-disabled:cursor-default has-disabled:opacity-60',
              !reduceMotion &&
                'transition-[background-color,color,box-shadow] duration-(--ui-motion-fast) ease-(--ui-motion-enter-ease)',
            )}
          >
            <input
              className='sr-only'
              type='radio'
              name={id}
              value={value}
              checked={purpose === value}
              onChange={() => onPurposeChange(value)}
            />
            <Icon aria-hidden className='hidden size-4 min-[390px]:block' />
            {SHARE_PURPOSE_LABELS[value]}
          </label>
        ))}
      </div>
    </FieldSet>
  )
}

interface PurposeFieldsProps {
  showPhone: boolean
  showEmail: boolean
  allowComments: boolean
  children?: ReactNode
  onShowPhoneChange: (value: boolean) => void
  onShowEmailChange: (value: boolean) => void
  onAllowCommentsChange: (value: boolean) => void
  disabled?: boolean
}

export default function PurposeFields({
  showPhone,
  showEmail,
  allowComments,
  children,
  onShowPhoneChange,
  onShowEmailChange,
  onAllowCommentsChange,
  disabled = false,
}: PurposeFieldsProps) {
  const id = useId()
  const reduceMotion = useReducedMotion()

  const permissions = [
    {
      name: 'phone',
      icon: Phone,
      label: '显示手机号',
      checked: showPhone,
      change: onShowPhoneChange,
    },
    {
      name: 'email',
      icon: Mail,
      label: '显示邮箱',
      checked: showEmail,
      change: onShowEmailChange,
    },
    {
      name: 'comments',
      icon: MessageCircle,
      label: '允许评论',
      checked: allowComments,
      change: onAllowCommentsChange,
    },
  ]

  return (
    <FieldSet className='min-w-0'>
      <FieldLegend variant='label' className='mb-2'>
        访问权限
      </FieldLegend>
      <div className='divide-y divide-border/75 rounded-xl bg-muted/55 px-3.5 sm:px-4'>
        {children}
        {permissions.map(({ name, label, checked, change, icon: Icon }) => {
          return (
            <Field key={name} orientation='horizontal'>
              <FieldLabel
                htmlFor={id + name}
                className='min-h-12 gap-2.5 font-normal'
              >
                <Icon aria-hidden className='size-4 text-muted-foreground' />
                {label}
              </FieldLabel>
              <Switch
                id={id + name}
                aria-label={label}
                className={
                  reduceMotion
                    ? 'transition-none [&_[data-slot=switch-thumb]]:transition-none'
                    : undefined
                }
                checked={checked}
                onCheckedChange={change}
                disabled={disabled}
              />
            </Field>
          )
        })}
      </div>
    </FieldSet>
  )
}
