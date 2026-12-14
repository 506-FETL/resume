import AnimatedContent from '@/components/motion/animated-content'
import type { SharePurpose } from '@/lib/supabase/resume/share.types'
import { useId, type ReactNode } from 'react'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import { Field, FieldLabel } from '@/components/ui/field'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { SHARE_PURPOSE_LABELS } from '@/lib/share-purpose'

export default function PurposeFields({
  purpose,
  showPhone,
  showEmail,
  onPurposeChange,
  onShowPhoneChange,
  onShowEmailChange,
  disabled = false,
  children,
}: {
  purpose: SharePurpose
  showPhone: boolean
  showEmail: boolean
  onPurposeChange?: (purpose: SharePurpose) => void
  onShowPhoneChange: (value: boolean) => void
  onShowEmailChange: (value: boolean) => void
  disabled?: boolean
  children?: ReactNode
}) {
  const id = useId()
  const reduceMotion = useReducedMotion()

  return (
    <div className='min-w-0 space-y-4 sm:col-span-2'>
      <Field>
        <FieldLabel htmlFor={onPurposeChange ? `${id}-purpose` : undefined}>
          分享用途
        </FieldLabel>
        {onPurposeChange ? (
          <Select
            value={purpose}
            onValueChange={(value) => onPurposeChange(value as SharePurpose)}
            disabled={disabled}
          >
            <SelectTrigger id={`${id}-purpose`} className='w-full'>
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              position='popper'
              style={reduceMotion ? { animationDuration: '0ms' } : undefined}
            >
              {Object.entries(SHARE_PURPOSE_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <p className='text-sm'>{SHARE_PURPOSE_LABELS[purpose]}</p>
        )}
        {onPurposeChange && (
          <AnimatedContent
            className='space-y-3'
            animationKey={purpose === 'application' ? 'fixed' : 'live'}
          >
            <p className='text-xs leading-5 text-muted-foreground'>
              {purpose === 'application'
                ? '固定版本，后续编辑不会改变链接内容。生成链接后仍需单独记录投递。'
                : '随编辑更新，访问者会看到你保存到云端的最新内容。'}
            </p>
            {children}
          </AnimatedContent>
        )}
      </Field>
      <Field orientation='horizontal'>
        <FieldLabel htmlFor={`${id}-phone`}>向访问者显示手机号</FieldLabel>
        <Switch
          id={`${id}-phone`}
          className={
            reduceMotion
              ? 'transition-none [&_[data-slot=switch-thumb]]:transition-none'
              : undefined
          }
          checked={showPhone}
          onCheckedChange={onShowPhoneChange}
          disabled={disabled}
        />
      </Field>
      <Field orientation='horizontal'>
        <FieldLabel htmlFor={`${id}-email`}>向访问者显示邮箱</FieldLabel>
        <Switch
          id={`${id}-email`}
          className={
            reduceMotion
              ? 'transition-none [&_[data-slot=switch-thumb]]:transition-none'
              : undefined
          }
          checked={showEmail}
          onCheckedChange={onShowEmailChange}
          disabled={disabled}
        />
      </Field>
      <p className='text-xs text-muted-foreground'>
        访问者可以查看简历，不能编辑。
        {purpose === 'showcase' || !showPhone || !showEmail
          ? '公开展示或隐藏任一联系方式时，访问者无法查看评论和附件。'
          : ''}
      </p>
    </div>
  )
}
