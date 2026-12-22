import { resumeHtmlToText } from '@/modules/import/adapters/text'
import { checkResume as check } from '../../domain/checks/rules'
import type { CheckSnapshot } from '../../domain/checks/types'
import type { PreparationRecord } from '../../domain/preparation/types'

export function checkResume(
  snapshot: CheckSnapshot,
  record: PreparationRecord,
  now = new Date(),
) {
  return check(resumeHtmlToText, snapshot, record, now)
}
