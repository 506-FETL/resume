import type { ReviewItem } from './types'
import type { AfterValue, Suggestion } from '@/pages/optimize/types'
import { Pencil, RotateCcw } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { isSuggestionReadyToApply } from '@/lib/ats/result/suggestion-readiness'
import { SuggestionValueRenderer } from '../../analysis/custom-editor/renderer'
import { ValueEditor } from '../../analysis/custom-editor/deferred'
import { severityConfig } from '@/pages/optimize/const'
import { useReducedMotion } from '@/hooks/use-reduced-motion'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'

export function ChangePreview({ item }: { item: ReviewItem }) {
  const { before, after, valueType } = item.suggestion

  return (
    <div className='grid min-w-0 gap-2 text-sm leading-6 lg:grid-cols-2'>
      <div className='min-w-0 space-y-1 rounded-lg bg-muted/60 p-3'>
        <p className='text-xs text-muted-foreground'>检测时的原文</p>
        <SuggestionValueRenderer value={before} valueType={valueType} />
      </div>
      <div className='min-w-0 space-y-1 rounded-lg bg-emerald-500/[0.07] p-3'>
        <p className='text-xs text-emerald-800 dark:text-emerald-300'>修改后</p>
        <SuggestionValueRenderer value={after} valueType={valueType} />
      </div>
    </div>
  )
}

interface Props {
  editing: boolean
  onToggle: () => void
  item: ReviewItem
  checked: boolean
  onCheck: (value: boolean) => void
  onEdit: (value: Suggestion) => void
}

export default function FindingCard({
  item,
  checked,
  onCheck,
  onEdit,
  editing,
  onToggle,
}: Props) {
  const { suggestion, original } = item

  const reduced = useReducedMotion()
  const severity = severityConfig[item.severity]
  const editable = !item.stale && (editing || !item.synced || !item.ready)

  function onValueChange(after: AfterValue) {
    const candidate = { ...suggestion, after, requiresUserInput: false }

    onEdit({
      ...candidate,
      requiresUserInput: !isSuggestionReadyToApply(candidate),
    })
  }

  const info = item.stale
    ? '原文已变化，请重新检测。'
    : !item.ready
      ? '调整后可勾选。'
      : item.synced
        ? '内容相同，仅同步报告。'
        : item.conflict
          ? '同一字段只能选一种改法。'
          : ''

  return (
    <Collapsible open={editing} onOpenChange={onToggle} asChild>
      <article className='min-w-0 space-y-3 border-b pb-5 last:border-none'>
        <div className='flex items-start gap-3'>
          <Checkbox
            className='mt-1'
            aria-label={'选择' + item.title}
            disabled={!item.ready}
            checked={checked}
            onCheckedChange={(value) => onCheck(value === true)}
          />
          <div className='min-w-0 flex-1 space-y-1'>
            <h4 className='text-[15px] leading-6 font-semibold'>
              {item.title}
            </h4>
            <p className='text-xs leading-5 text-muted-foreground text-pretty'>
              <span className={cn('max-[360px]:block', severity.badgeText)}>
                {severity.label}
              </span>
              <span className='max-[360px]:hidden'> · </span>
              {item.field}
            </p>
          </div>
          {editable && (
            <CollapsibleTrigger asChild>
              <Button size='sm' variant='ghost'>
                <Pencil />
                {editing ? '收起' : '调整'}
              </Button>
            </CollapsibleTrigger>
          )}
        </div>
        <div className='min-w-0 space-y-3 sm:pl-7'>
          {item.reason && item.reason !== item.title && (
            <p className='leading-6 text-muted-foreground'>{item.reason}</p>
          )}
          {info && (
            <p
              className={cn(
                'text-xs leading-5',
                item.synced
                  ? 'text-muted-foreground'
                  : 'text-amber-800 dark:text-amber-300',
              )}
            >
              {info}
            </p>
          )}
          <ChangePreview item={item} />
          {editable && (
            <CollapsibleContent
              inert={!editing}
              style={reduced ? { animationDuration: '0s' } : undefined}
              className='overflow-hidden'
            >
              <div className='p-1'>
                {suggestion.valueType === 'string' ? (
                  <Textarea
                    aria-label={'调整' + item.field}
                    value={String(suggestion.after ?? '')}
                    onChange={(event) => onValueChange(event.target.value)}
                  />
                ) : (
                  <ValueEditor
                    valueType={suggestion.valueType}
                    value={suggestion.after}
                    onChange={onValueChange}
                  />
                )}
              </div>
            </CollapsibleContent>
          )}
          {suggestion !== original && (
            <Button variant='ghost' size='sm' onClick={() => onEdit(original)}>
              <RotateCcw />
              还原建议
            </Button>
          )}
        </div>
      </article>
    </Collapsible>
  )
}
