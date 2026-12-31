import { ArrowRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { computeFieldDiff } from './compute-field-diff'

export function DiffStat({
  additions,
  deletions,
  className,
}: {
  additions: number
  deletions: number
  className?: string
}) {
  if (additions === 0 && deletions === 0) return null

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 font-mono text-xs',
        className,
      )}
    >
      {additions > 0 && (
        <span className='text-emerald-600 dark:text-emerald-400'>
          +{additions}
        </span>
      )}
      {deletions > 0 && (
        <span className='text-rose-600 dark:text-rose-400'>-{deletions}</span>
      )}
    </span>
  )
}

export function FieldDiffView({
  sectionKey,
  before,
  after,
}: {
  sectionKey: string
  before: unknown
  after: unknown
}) {
  const changes = computeFieldDiff(sectionKey, before, after)

  if (changes.length === 0)
    return <p className='text-muted-foreground'>无字段变更</p>

  return (
    <ul className='flex flex-col gap-2'>
      {changes.map((c) => (
        <li
          key={`${c.path}-${c.kind}`}
          className='rounded-md border bg-muted/30 p-2 text-xs'
        >
          <div className='mb-1 font-medium text-foreground'>{c.path}</div>
          <div className='flex items-center gap-2'>
            <span className='min-w-0 flex-1 whitespace-pre-wrap wrap-break-word text-rose-600 line-through decoration-rose-300'>
              {c.before}
            </span>
            <ArrowRight className='size-3.5 shrink-0 text-muted-foreground' />
            <span className='min-w-0 flex-1 whitespace-pre-wrap wrap-break-word text-emerald-600'>
              {c.after}
            </span>
          </div>
        </li>
      ))}
    </ul>
  )
}
