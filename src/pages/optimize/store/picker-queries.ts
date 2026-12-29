import {
  readOfflineResumeOption,
  readOfflineResumeOptionPage,
} from '@/modules/resume/adapters/indexeddb/options'
import { readOwnedResumeLabel } from '@/modules/resume/adapters/supabase/owned-metadata'
import { readResumeReportOptions as readCloudAtsResumePage } from '@/modules/resume/adapters/supabase/ats-projections'

export { readMissingOptionScores } from '@/modules/optimization/adapters/reports-service'

export type {
  ResumeReportOption as AtsResumeOption,
  ResumeReportScore as OptionScore,
} from '@/modules/resume/contracts/report-projections'

export type ResumeSource = 'online' | 'offline'

const PAGE_SIZE = 10

export async function readSelectedResumeOption(
  id: string,
  source: ResumeSource,
  owner: string | null,
) {
  if (source === 'offline') {
    return { ...(await readOfflineResumeOption(id)), report: null }
  }

  if (!owner) throw new Error('用户未登录')

  return readOwnedResumeLabel(id, owner)
}

async function readLocalPage(offset: number) {
  const { items, hasMore } = await readOfflineResumeOptionPage(
    offset,
    PAGE_SIZE,
  )

  return { items: items.map((item) => ({ ...item, report: null })), hasMore }
}

export async function readAtsResumePage(
  source: ResumeSource,
  owner: string | null,
  offset: number,
) {
  if (source === 'offline') return readLocalPage(offset)
  if (!owner) return { items: [], hasMore: false }

  return readCloudAtsResumePage(owner, offset, PAGE_SIZE)
}
