import { readResumeReportSelection } from '@/modules/resume/adapters/supabase/ats-projections'
import { bindLatestAtsSelection } from '@/modules/optimization/adapters/ats'

export {
  createAtsConfig,
  findSavedAtsReport,
  getAtsFromUserId,
  getAtsReport,
  setChecklistProgress,
} from '@/modules/optimization/adapters/ats'

export const readLatestAtsSelection = bindLatestAtsSelection(
  readResumeReportSelection,
)

export { readMissingOptionScores } from '@/modules/optimization/adapters/ats-picker'
