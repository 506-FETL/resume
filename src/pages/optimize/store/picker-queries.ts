import {
  readOfflineResumeOption,
  readOfflineResumeOptionPage,
} from '@/composition/resume/catalog/local-options'
import { readOwnedResumeLabel } from '@/composition/resume/content/owned-content'
import { readResumeReportOptions as readCloudAtsResumePage } from '@/composition/resume/catalog/ats-projections'

export { readMissingOptionScores } from '@/composition/optimization/report-options'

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
