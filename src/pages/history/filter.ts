import type { HistoryTimelineFilter as VersionFilterCriteria } from '@/modules/resume/contracts/history-list'

export type { VersionFilterCriteria }

export type VersionSortOrder = VersionFilterCriteria['sort']

export const DEFAULT_VERSION_FILTER: VersionFilterCriteria = {
  keyword: '',
  source: 'all',
  milestoneOnly: false,
  sort: 'newest',
}

/** 当前筛选是否处于「激活」状态（非默认），用于给筛选入口显示徽标。 */
export function isFilterActive(criteria: VersionFilterCriteria): boolean {
  return (
    criteria.source !== 'all' ||
    criteria.milestoneOnly ||
    criteria.sort !== 'newest'
  )
}
