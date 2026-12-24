import { Check, UserRound } from 'lucide-react'
import { useId } from 'react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import type { TrackerContact } from '@/modules/tracker/contracts/jobs'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION } from '@/lib/motion'

type AvatarValue = NonNullable<TrackerContact['avatar']>

const portraits = [
  { value: 'woman', label: '女头像' },
  { value: 'man', label: '男头像' },
] as const

export function ContactAvatar({ value }: { value: AvatarValue }) {
  return (
    <Avatar aria-hidden size='lg' className='after:hidden'>
      <AvatarImage src={`/tracker-art/contact-${value}.svg`} alt='' />
      <AvatarFallback>
        <UserRound className='size-4 text-muted-foreground' />
      </AvatarFallback>
    </Avatar>
  )
}

export function ContactAvatarPicker({
  value,
  onChange,
  disabled,
}: {
  value: AvatarValue
  onChange: (value: AvatarValue) => void
  disabled: boolean
}) {
  const groupId = useId()
  const reduce = useReducedMotion()
  const style = { transitionDuration: reduce ? '0s' : `${DURATION.fast}s` }

  return (
    <fieldset disabled={disabled} className='min-w-0 disabled:opacity-60'>
      <legend className='sr-only'>头像</legend>
      <div className='flex items-center gap-3'>
        <span aria-hidden className='text-xs text-muted-foreground'>
          头像
        </span>
        {portraits.map((portrait) => (
          <label
            key={portrait.value}
            className='group relative cursor-pointer has-disabled:cursor-not-allowed'
          >
            <input
              type='radio'
              name={groupId}
              value={portrait.value}
              aria-label={portrait.label}
              className='peer sr-only'
              checked={value === portrait.value}
              onChange={() => onChange(portrait.value)}
            />
            <span
              className='block rounded-full border-2 border-transparent p-0.5 transition-colors group-hover:border-muted-foreground/40 peer-checked:border-indigo-600 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring dark:peer-checked:border-indigo-400'
              style={style}
            >
              <ContactAvatar value={portrait.value} />
            </span>
            <span
              aria-hidden
              className='absolute right-0 bottom-0 grid size-4 place-items-center rounded-full bg-indigo-600 text-white opacity-0 ring-2 ring-background transition-opacity peer-checked:opacity-100'
              style={style}
            >
              <Check className='size-3' strokeWidth={3} />
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
