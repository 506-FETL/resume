import { readResumeReportSelection } from '@/composition/resume/catalog/ats-projections'
import { bindLatestAtsSelection } from '@/modules/optimization/adapters/ats'

export {
  createAtsConfig,
  getAtsFromUserId,
  getAtsReport,
  applyAtsSuggestions,
  setChecklistProgress,
} from '@/modules/optimization/adapters/ats'

export { buildAtsCreatePayload } from '@/modules/optimization/adapters/ats-payload'

export const readLatestAtsSelection = bindLatestAtsSelection(
  readResumeReportSelection,
)
