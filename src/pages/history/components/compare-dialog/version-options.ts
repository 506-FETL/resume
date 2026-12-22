import type { ComparisonChoice, VersionOption } from './use-comparison'
import { listComparisonVersions } from '@/modules/resume/adapters/history/queries/comparison'
import { createOptionWindow } from '../../store/option-window'
import useHistoryStore from '../../store'

export function versionName(option: ComparisonChoice) {
  return option === 'current' ? '当前内容' : `第 ${option.version_no} 版`
}

export function versionOptions(resumeId: string, total: number | null) {
  const pages = createOptionWindow<VersionOption>((owner, offset, limit) =>
    listComparisonVersions(owner, resumeId, offset, limit),
  )

  const { versionPage, versionFilter, timelineVersions, versionsLoaded } =
    useHistoryStore.getState()

  if (
    versionsLoaded &&
    total !== null &&
    versionPage === 0 &&
    !versionFilter.keyword.trim() &&
    !versionFilter.milestoneOnly &&
    versionFilter.source === 'all' &&
    versionFilter.sort === 'newest'
  ) {
    pages.setState({
      items: timelineVersions,
      ready: true,
      hasMore: timelineVersions.length < total,
    })
  }

  return pages
}
