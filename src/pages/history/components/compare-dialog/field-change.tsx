import {
  ArrowRight,
  ChevronRight,
  CirclePlus,
  Eraser,
  PencilLine,
} from 'lucide-react'
import { useMemo } from 'react'
import { cn } from '@/lib/utils'
import type { FieldDiff } from '../../compare'
import { compareWords } from './compare-words'

const states = {
  added: {
    label: '新增',
    icon: CirclePlus,
    color: 'text-emerald-700 dark:text-emerald-400',
  },
  removed: {
    label: '清空',
    icon: Eraser,
    color: 'text-rose-700 dark:text-rose-400',
  },
  modified: {
    label: '修改',
    icon: PencilLine,
    color: 'text-sky-700 dark:text-sky-400',
  },
}

export default function FieldChange({
  field,
  section,
  from,
  to,
  single,
}: {
  field: FieldDiff
  section: string
  from: string
  to: string
  single: boolean
}) {
  const { label, icon: Icon, color } = states[field.kind]

  const parts = useMemo(
    () => (field.photo ? null : compareWords(field.before, field.after)),
    [field],
  )

  const long =
    field.photo ||
    [field.before, field.after].some(
      (text) => text.length > 14 || text.includes('\n'),
    )

  function value(side: 'before' | 'after', version: string) {
    const text = field[side]
    const target = side === 'after'

    return (
      <dl className='min-w-0'>
        <dt
          className={cn(
            'mb-1 text-xs leading-4 text-muted-foreground',
            !single && (long ? 'sm:sr-only' : 'sr-only'),
          )}
        >
          {version}
        </dt>
        <dd
          className={cn(
            'whitespace-pre-wrap text-pretty text-sm leading-6 [overflow-wrap:anywhere]',
            !long && 'text-[15px] font-medium',
            !target && !single && 'font-normal text-foreground/80',
            !text && 'font-normal text-muted-foreground',
          )}
        >
          {!text ? (
            '未填写'
          ) : field.photo ? (
            <img
              alt={version + '的照片'}
              src={text}
              className='max-h-24 max-w-full rounded-md'
            />
          ) : (
            parts?.[side].map((part) => {
              if (!part.changed) return part.text

              return target ? (
                <ins
                  key={part.start}
                  className='rounded-sm bg-emerald-100 text-emerald-950 decoration-emerald-600 underline-offset-4 dark:bg-emerald-950 dark:text-emerald-200 dark:decoration-emerald-400'
                >
                  {part.text}
                </ins>
              ) : (
                <del
                  key={part.start}
                  className='rounded-sm bg-rose-100 text-rose-900 decoration-rose-600 dark:bg-rose-950 dark:text-rose-200 dark:decoration-rose-400'
                >
                  {part.text}
                </del>
              )
            })
          )}
        </dd>
      </dl>
    )
  }

  return (
    <article className={cn('min-w-0 py-4', single && 'py-5')}>
      <div
        className={cn(
          'mb-2 flex items-start justify-between gap-3',
          single && 'mb-3',
        )}
      >
        <h3 className='flex min-w-0 items-start gap-1.5 text-sm leading-5'>
          <span className='shrink-0 text-muted-foreground'>{section}</span>
          <ChevronRight
            aria-hidden
            className='mt-0.5 size-4 shrink-0 text-muted-foreground/60'
          />
          <span className='font-semibold [overflow-wrap:anywhere]'>
            {field.label}
          </span>
        </h3>
        <span
          className={cn(
            'flex shrink-0 items-center gap-1 text-xs font-medium leading-5',
            color,
          )}
        >
          <Icon className='size-3.5' aria-hidden />
          {label}
        </span>
      </div>
      <div
        className={cn(
          'grid min-w-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-4 sm:gap-[22px]',
          single && 'rounded-lg bg-muted/55 p-3 sm:p-4',
          long && 'max-sm:grid-cols-1 max-sm:gap-2',
        )}
      >
        {value('before', from)}
        <ArrowRight
          aria-hidden
          className={cn(
            'size-4 self-center text-muted-foreground',
            long && 'max-sm:hidden',
          )}
        />
        {value('after', to)}
      </div>
    </article>
  )
}
