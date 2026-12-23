import type { SuggestionKind, ValueType } from './ats.ts'

export const SUGGESTION_KINDS: ReadonlySet<SuggestionKind> =
  new Set<SuggestionKind>([
    'replace_text',
    'replace_value',
    'fill_field',
    'normalize_date',
  ])

export const VALUE_TYPES: ReadonlySet<ValueType> = new Set<ValueType>([
  'string',
  'number',
  'boolean',
  'html_string',
  'string_array',
  'object_array',
])

export const PERSISTED_VALUE_TYPES: ReadonlySet<ValueType> = new Set<ValueType>(
  [
    ...VALUE_TYPES,
    'object',
    'date_range',
    'skill_list',
    'skill_item',
    'certificate_list',
  ],
)
