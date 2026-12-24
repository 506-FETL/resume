import { Eye, EyeOff, Mail, LockKeyhole } from 'lucide-react'
import { AuthFocusContext } from './focus'
import { use, useState, type ReactNode } from 'react'
import { Field, FieldLabel } from '@/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { AnimatedContent } from '@/components/motion/animated-content'

interface FieldProps {
  value: string
  onChange: (value: string) => void
}

export function EmailField({
  value,
  onChange,
  recovery,
}: FieldProps & { recovery: boolean }) {
  const setFocus = use(AuthFocusContext)

  return (
    <Field>
      <FieldLabel htmlFor='email'>邮箱</FieldLabel>
      <InputGroup className='h-11'>
        <InputGroupInput
          id='email'
          onFocus={() => setFocus('email')}
          name='email'
          type='email'
          required
          autoComplete='email'
          placeholder={recovery ? '输入注册邮箱' : 'name@example.com'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <InputGroupAddon className='pl-3'>
          <Mail aria-hidden />
        </InputGroupAddon>
      </InputGroup>
    </Field>
  )
}

export function PasswordField({
  value,
  onChange,
  create = false,
  repeat = false,
  children,
}: FieldProps & { create?: boolean; repeat?: boolean; children?: ReactNode }) {
  const setFocus = use(AuthFocusContext)
  const [visible, setVisible] = useState(false)
  const reduced = useReducedMotion()
  const id = repeat ? 'repeat-password' : 'password'
  const label = repeat ? '确认密码' : '密码'
  const help = create && !repeat
  const Icon = visible ? EyeOff : Eye

  return (
    <Field>
      <div className='flex items-center justify-between gap-2'>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {help && (
          <span className='sr-only' id='password-help'>
            至少 6 个字符
          </span>
        )}
        {children}
      </div>
      <InputGroup
        className='h-11'
        onFocus={() => setFocus(visible ? 'peek' : 'password')}
      >
        <InputGroupInput
          id={id}
          name={id}
          type={visible ? 'text' : 'password'}
          required
          autoComplete={create ? 'new-password' : 'current-password'}
          placeholder={
            repeat ? '再次输入密码' : create ? '至少 6 个字符' : '输入密码'
          }
          minLength={create ? 6 : undefined}
          aria-describedby={help ? 'password-help' : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <InputGroupAddon className='pl-3'>
          <LockKeyhole aria-hidden />
        </InputGroupAddon>
        <InputGroupAddon align='inline-end'>
          <InputGroupButton
            size='icon-sm'
            className='size-9'
            aria-label={(visible ? '隐藏' : '显示') + label}
            aria-controls={id}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setVisible(!visible)
              setFocus(visible ? 'password' : 'peek')
            }}
          >
            {reduced ? (
              <Icon aria-hidden />
            ) : (
              <AnimatedContent
                as='span'
                mode='popLayout'
                animationKey={visible ? 'show' : 'hide'}
                className='relative inline-flex'
              >
                <Icon aria-hidden />
              </AnimatedContent>
            )}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </Field>
  )
}
