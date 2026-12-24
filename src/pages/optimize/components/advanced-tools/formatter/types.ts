import type {
  SuggestionEdits,
  SuggestionReview,
} from '@/modules/optimization/domain/ats/result/selection'

export interface ReviewItem extends SuggestionReview {
  field: string
}

export type Edits = SuggestionEdits
