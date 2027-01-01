import type {
  Evidence,
  Suggestion,
  ValueType,
} from '@/modules/optimization/contracts/ats.ts'
import { toInternalSuggestionValueType } from './suggestion-readiness.ts'
import { isRecord } from './values.ts'

function fieldType({
  locate,
  rawValue,
}: Pick<Evidence, 'locate' | 'rawValue'>): ValueType {
  if (typeof rawValue === 'number' || typeof rawValue === 'boolean')
    return typeof rawValue === 'number' ? 'number' : 'boolean'
  if (Array.isArray(rawValue)) {
    if (
      /(?:^|\.)(?:skills|certificates|hobbies)$/i.test(locate.path) ||
      rawValue.some(isRecord)
    )
      return toInternalSuggestionValueType('object_array', locate.path)

    return 'string_array'
  }
  if (isRecord(rawValue)) return 'object'
  if (
    typeof rawValue === 'string' &&
    (/<[a-z][\s\S]*>/i.test(rawValue) ||
      /(?:info|description|\.content)$/i.test(locate.path))
  )
    return 'html_string'

  return 'string'
}

// 缺少可靠改写时，编辑器从同一字段的原值开始，用户填写后才允许采纳。
export function buildFallbackSuggestion(
  field: Pick<Evidence, 'locate' | 'rawValue'>,
  reason: string,
): Suggestion {
  const { locate, rawValue } = field
  const valueType = fieldType(field)

  const dateRange =
    valueType === 'string_array' &&
    /duration|dateRange|时间|日期/i.test(locate.path + locate.fieldLabel)

  return {
    kind: dateRange
      ? 'normalize_date'
      : valueType === 'html_string'
        ? 'replace_text'
        : 'replace_value',
    valueType,
    locate,
    before: rawValue,
    after: rawValue,
    reason,
    fixed: false,
    requiresUserInput: true,
  }
}
