import { Laptop, Moon, Sun } from 'lucide-react'
import { useTheme } from '@/components/theme-provider'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { DURATION, EASE } from '@/lib/motion'
import { cn } from '@/lib/utils'

const themes = [
  { key: 'light', label: '浅色', icon: Sun },
  { key: 'dark', label: '深色', icon: Moon },
  { key: 'system', label: '跟随系统', icon: Laptop },
] as const

function WorkspacePreview({
  dark = false,
  split = false,
}: {
  dark?: boolean
  split?: boolean
}) {
  return (
    <svg
      viewBox='0 0 180 90'
      aria-hidden='true'
      className={cn(
        'w-full',
        dark ? 'bg-[#222] text-[#333]' : 'bg-[#f5f5f5] text-white',
        split &&
          'absolute inset-0 [clip-path:polygon(67%_0,100%_0,100%_100%,33%_100%)]',
      )}
    >
      <g fill='currentColor' stroke={dark ? '#494949' : '#dedede'}>
        <path d='M-1-1H45V91H-1Z' />
        <path d='M45-1H181V17H45Z' />
        <path d='M72 27H153V91H72Z' />
      </g>
      <rect x='10' y='14' width='9' height='10' rx='2' fill='#ffbe36' />
      <path
        d='M10 36h25M10 43h25M10 50h25'
        stroke={dark ? '#494949' : '#d7d7d7'}
        strokeWidth='3'
      />
      <path
        d='M84 41h23'
        stroke={dark ? '#d7d7d7' : '#505050'}
        strokeWidth='4'
        strokeLinecap='round'
      />
      <path
        d='M84 52h58M84 59h58M84 66h58M84 73h58'
        stroke={dark ? '#474747' : '#e7e7e7'}
        strokeWidth='3'
        strokeLinecap='round'
      />
    </svg>
  )
}

export function PreferencesCard() {
  const { theme, setTheme, resolvedTheme } = useTheme()
  const reduced = useReducedMotion()
  const selected = themes.findIndex((item) => item.key === theme)

  return (
    <fieldset className='min-w-0'>
      <legend className='mb-4 text-base leading-6 font-semibold sm:text-[17px] sm:mb-5'>
        外观偏好
      </legend>
      <div className='relative grid grid-cols-3 gap-(--theme-gap) [--theme-gap:12px] sm:[--theme-gap:18px]'>
        {themes.map(({ key, label, icon: Icon }) => (
          <label key={key} className='group/theme min-w-0 cursor-pointer'>
            <input
              className='peer sr-only'
              type='radio'
              name='profile-theme'
              value={key}
              checked={key === theme}
              onClick={(event) =>
                event.currentTarget.focus({ preventScroll: true })
              }
              onChange={() => setTheme(key)}
            />
            <span className='relative block overflow-hidden rounded-lg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-[6px] peer-focus-visible:outline-ring after:absolute after:inset-0 after:rounded-[inherit] after:border after:border-foreground/10 group-hover/theme:after:border-foreground/30'>
              <WorkspacePreview dark={key === 'dark'} />
              {key === 'system' && <WorkspacePreview dark split />}
            </span>
            <span className='mt-3 flex items-center justify-center gap-1 whitespace-nowrap text-xs text-muted-foreground peer-checked:font-medium peer-checked:text-foreground sm:gap-1.5 sm:text-[13px]'>
              <Icon className='size-3.5' aria-hidden />
              {label}
            </span>
          </label>
        ))}
        <span
          aria-hidden='true'
          className='pointer-events-none absolute inset-x-0 top-0 col-start-1 col-end-2 aspect-[2] rounded-lg outline-2 outline-offset-2 outline-foreground'
          style={{
            transform: `translateX(calc(${selected} * (100% + var(--theme-gap))))`,
            transition: reduced
              ? 'none'
              : `transform ${DURATION.base}s cubic-bezier(${EASE.out.join(',')})`,
          }}
        />
      </div>
      <span className='sr-only' role='status'>
        {resolvedTheme === 'dark' ? '深色主题' : '浅色主题'}
      </span>
    </fieldset>
  )
}
