import type {
  LatestHistoryVersion,
  ResumeHistoryVersionListRow,
  ResumeVersionSourceType,
} from './history'

export const HISTORY_PAGE_SIZE = 10

export interface HistoryTimelineFilter {
  keyword: string
  source: ResumeVersionSourceType | 'all'
  milestoneOnly: boolean
  sort: 'newest' | 'oldest'
}

export interface HistoryVersionPage {
  total: number
  latest: LatestHistoryVersion | null
  items: ResumeHistoryVersionListRow[]
}

export type ComparisonVersion = Pick<
  ResumeHistoryVersionListRow,
  'id' | 'version_no' | 'created_at'
>
