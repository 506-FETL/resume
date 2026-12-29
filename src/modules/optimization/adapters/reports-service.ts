import { readResumeReportSelection } from '@/modules/resume/adapters/supabase/ats-projections'
import { bindLatestAtsSelection } from '@/modules/optimization/adapters/ats'

export {
  createAtsConfig,
  getAtsFromUserId,
  getAtsReport,
  setChecklistProgress,
} from '@/modules/optimization/adapters/ats'

export { buildAtsCreatePayload } from '@/modules/optimization/adapters/ats-payload'

export const readLatestAtsSelection = bindLatestAtsSelection(
  readResumeReportSelection,
)

export { readMissingOptionScores } from '@/modules/optimization/adapters/ats-picker'
