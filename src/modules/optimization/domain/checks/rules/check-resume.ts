import type { PreparationRecord } from '@/modules/optimization/domain/preparation/types'
import {
  checkIssueSignature,
  collectCheckFields,
  type ReadText,
} from '../targets'
import type {
  CheckSnapshot,
  CheckTarget,
  ResumeCheckIssue,
  ResumeCheckResult,
} from '../types'
import { checkContactFields } from './contact'
import { checkExperienceDates } from './experience-dates'
import type { NewIssue } from './issue-types'
import { checkSourceEvidence } from './source-evidence'
import { checkTerminology } from './terminology'

export function checkResume(
  toText: ReadText,
  snapshot: CheckSnapshot,
  record: PreparationRecord,
  now: Date,
): ResumeCheckResult {
  const issues: ResumeCheckIssue[] = []
  const aiEvidence: CheckTarget[] = []
  const fields = collectCheckFields(toText, snapshot)
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())

  const add = (issue: NewIssue) => {
    const signature = checkIssueSignature(snapshot, issue.targets)

    issues.push({
      ...issue,
      source: 'rule',
      signature,
      resolved: record.resolutions[issue.id]?.signature === signature,
    })
  }

  checkContactFields(toText, snapshot, add)
  checkExperienceDates(toText, snapshot, fields, today, add)
  checkTerminology(snapshot, fields, add)
  checkSourceEvidence(toText, snapshot, record, fields, aiEvidence, add)

  return { issues, aiEvidence }
}
