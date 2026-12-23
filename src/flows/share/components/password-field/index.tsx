import { SHARE_PASSWORD_LIMIT } from '@/modules/share/contracts/management'
import { LockKeyhole } from 'lucide-react'
import { useId, useState } from 'react'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Switch } from '@/components/ui/switch'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import VisibilityIcon from '../visibility-icon'

interface PasswordFieldProps {
  enabled: boolean
  hasPassword?: boolean
  value: string
  disabled: boolean
  error?: string | null
  onEnabledChange: (enabled: boolean) => void
  onChange: (password: string) => void
}

export default function PasswordField({
  enabled,
  hasPassword,
  value,
  disabled,
  error,
  onEnabledChange,
  onChange,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false)
  const id = useId()
  const reduceMotion = useReducedMotion()

  return (
    <Collapsible open={enabled}>
      <Field orientation='horizontal'>
        <FieldLabel htmlFor={id} className='min-h-12 gap-2.5 font-normal'>
          <LockKeyhole aria-hidden className='size-4 text-muted-foreground' />
          需要访问密码
          {hasPassword && (
            <span className='text-xs text-muted-foreground'>
              {enabled ? '已设置' : '保存后移除'}
            </span>
          )}
        </FieldLabel>
        <Switch
          id={id}
          className={
            reduceMotion
              ? 'transition-none [&_[data-slot=switch-thumb]]:transition-none'
              : undefined
          }
          checked={enabled}
          disabled={disabled}
          aria-controls={id + '-input'}
          onCheckedChange={(next) => {
            setVisible(false)
            onEnabledChange(next)
          }}
        />
      </Field>
      <CollapsibleContent
        id={id + '-input'}
        inert={!enabled}
        aria-hidden={!enabled}
        style={{
          animationDuration: `${(reduceMotion ? 0 : enabled ? DURATION.base : DURATION.fast) * 1000}ms`,
          animationTimingFunction: `cubic-bezier(${(enabled ? EASE.out : EASE.in).join(',')})`,
        }}
      >
        <Field
          className='gap-2 px-0.5 pt-0.5 pb-3.5'
          data-invalid={Boolean(error)}
        >
          <InputGroup className='bg-background'>
            <InputGroupInput
              aria-label={hasPassword ? '新密码' : '访问密码'}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? id + '-error' : undefined}
              type={visible ? 'text' : 'password'}
              value={value}
              placeholder={
                hasPassword ? '输入新密码，留空保留原密码' : '输入访问密码'
              }
              maxLength={SHARE_PASSWORD_LIMIT}
              autoComplete='new-password'
              disabled={disabled || !enabled}
              onChange={(event) => onChange(event.target.value)}
            />
            <InputGroupAddon align='inline-end'>
              <InputGroupButton
                size='icon-sm'
                aria-label={visible ? '隐藏访问密码' : '显示访问密码'}
                disabled={disabled}
                onClick={() => setVisible(!visible)}
              >
                <VisibilityIcon visible={visible} />
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          {error && <FieldError id={id + '-error'}>{error}</FieldError>}
        </Field>
      </CollapsibleContent>
    </Collapsible>
  )
}
