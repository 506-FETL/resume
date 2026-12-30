import type { Suggestion, ValueType } from '@/pages/optimize/types'
import { classifyValue } from '@/pages/optimize/utils'
import {
  EmptyValue,
  HtmlStringValue,
  CertificateListValue,
  DateRangeValue,
  ObjectArrayValue,
  ObjectValue,
  SkillItemValue,
  SkillListValue,
  StringArrayValue,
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
  const field = classifyValue(value)

  if (field.type === 'empty') return <EmptyValue />
  if (valueType === 'html_string' && typeof value === 'string')
    return <HtmlStringValue value={value} variant={variant} />

  switch (field.type) {
    case 'skill_list':
      return <SkillListValue value={field.value} variant={variant} />
    case 'skill_item':
      return <SkillItemValue value={field.value} variant={variant} />
    case 'certificate_list':
      return <CertificateListValue value={field.value} variant={variant} />
    case 'date_range':
      return <DateRangeValue value={field.value} variant={variant} />
    case 'object':
      return <ObjectValue value={field.value} variant={variant} />
    case 'object_array':
      return <ObjectArrayValue value={field.value} variant={variant} />
    case 'string_array':
      return <StringArrayValue value={field.value} variant={variant} />
    case 'string':
      return <StringValue value={field.value} variant={variant} />
  }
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
