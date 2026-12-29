import { resumeHtmlToText } from '@/lib/html/resume-text'
import { checkResume as check } from '@/modules/optimization/domain/checks/rules/check-resume'
import type { CheckSnapshot } from '@/modules/optimization/domain/checks/types'
import type { PreparationRecord } from '@/modules/optimization/domain/preparation/types'

export {
  checkIssueSignature,
  collectCheckFields,
  createCheckPatch,
} from '@/modules/optimization/adapters/checks/targets'

export function checkResume(
  snapshot: CheckSnapshot,
  record: PreparationRecord,
  now = new Date(),
) {
  return check(resumeHtmlToText, snapshot, record, now)
}

export { checkResumeLayout } from '@/modules/optimization/adapters/checks/layout'
