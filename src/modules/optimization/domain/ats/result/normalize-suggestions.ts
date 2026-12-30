import {
  SUGGESTION_KINDS,
  VALUE_TYPES,
} from '@/modules/optimization/contracts/suggestion-values.ts'
import type {
  AfterValue,
  Suggestion,
  SuggestionKind,
  ValueType,
} from '@/modules/optimization/contracts/ats.ts'
import type { AtsAssessmentField } from '../types.ts'
import { resolveField } from './field-catalog.ts'
import {
  isValidSuggestionValue,
  toInternalSuggestionValueType,
} from './suggestion-readiness.ts'
import { deepEqual, isRecord, readString } from './values.ts'

export function normalizeSuggestion(
  rawSuggestion: unknown,
  catalog: Map<string, AtsAssessmentField>,
): Suggestion | null {
  if (!isRecord(rawSuggestion)) return null

  const field = resolveField(rawSuggestion.locate, catalog)

  if (
    !field ||
    field.rawValue === null ||
    !deepEqual(rawSuggestion.before, field.rawValue)
  )
    return null

  const kind = rawSuggestion.kind
  const valueType = rawSuggestion.valueType

  if (
    !SUGGESTION_KINDS.has(kind as SuggestionKind) ||
    !VALUE_TYPES.has(valueType as ValueType)
  )
    return null

  const suggestion: Suggestion = {
    kind: kind as SuggestionKind,
    valueType: toInternalSuggestionValueType(
      valueType as ValueType,
      field.locate.path,
    ),
    locate: field.locate,
    before: field.rawValue,
    after: rawSuggestion.after as AfterValue,
    reason: readString(rawSuggestion.reason, '请结合真实情况确认后再应用。'),
    fixed: false,
  }

  return isValidSuggestionValue(suggestion) ? suggestion : null
}
