import type { Suggestion, ValueType } from '@/pages/optimize/types'
import { detectValueType, isEmptyValue } from '@/pages/optimize/utils'
import {
  EmptyValue,
  HtmlStringValue,
  RENDERER_MAP,
  StringValue,
} from './field-renderers'

interface SuggestionValueRendererProps {
  value: unknown
  valueType: ValueType
  variant?: 'before' | 'after'
}

export function SuggestionValueRenderer({
  value,
  valueType,
  variant,
}: SuggestionValueRendererProps) {
  if (isEmptyValue(value)) return <EmptyValue />

  if (valueType === 'html_string')
    return <HtmlStringValue value={value as string} variant={variant} />

  const detectedType = detectValueType(value)
  const Renderer = RENDERER_MAP[detectedType] || StringValue

  return <Renderer value={value} variant={variant} />
}

export function SuggestionCompareCard({
  before,
  after,
  valueType,
}: Pick<Suggestion, 'before' | 'after' | 'valueType'>) {
  return (
    <div className='grid min-w-0 gap-2 text-sm leading-6 lg:grid-cols-2'>
      <div className='min-w-0 space-y-1 rounded-lg bg-muted/60 px-3 py-2.5'>
        <p className='text-xs font-medium text-muted-foreground'>
          检测时的原文
        </p>
        <SuggestionValueRenderer
          value={before}
          valueType={valueType}
          variant='before'
        />
      </div>
      <div className='min-w-0 space-y-1 rounded-lg bg-emerald-500/[0.07] px-3 py-2.5'>
        <p className='text-xs font-medium text-emerald-800 dark:text-emerald-300'>
          修改后
        </p>
        <SuggestionValueRenderer
          value={after}
          valueType={valueType}
          variant='after'
        />
      </div>
    </div>
  )
}
