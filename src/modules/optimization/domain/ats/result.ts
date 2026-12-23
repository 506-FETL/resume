export {
  getAtsGrade,
  normalizeAtsEvaluationResult,
} from './result/evaluation.ts'

export { ensureAtsFindingsHaveSuggestions } from './result/persisted-findings.ts'

export {
  hasUnresolvedSuggestionInput,
  isSuggestionReadyToApply,
} from './result/suggestion-readiness.ts'
