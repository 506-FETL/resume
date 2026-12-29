import type { ComparisonChoice, VersionOption } from './use-comparison'
import { listComparisonVersions } from '@/modules/resume/adapters/history/queries/comparison'
import useUserStore from '@/modules/identity/store'
import { optionQuery, useOptionWindow } from '../../store/option-window'
import useHistoryStore from '../../store'

export function versionName(option: ComparisonChoice) {
  return option === 'current' ? '当前内容' : `第 ${option.version_no} 版`
}

export function useVersionOptions(resumeId: string, total: number | null) {
  const owner = useUserStore((s) => s.currentUser?.id ?? '')

  const snapshotGeneration = useHistoryStore((s) =>
    s.versionSummaryReady && s.resumeId === resumeId
      ? s.snapshotGeneration
      : null,
  )

  const latestId = useHistoryStore((s) => s.latestVersion?.id)

  const { versionPage, versionFilter, timelineVersions, versionsLoaded } =
    useHistoryStore.getState()

  const seed =
    snapshotGeneration !== null &&
    versionsLoaded &&
    total !== null &&
    versionPage === 0 &&
    !versionFilter.keyword.trim() &&
    !versionFilter.milestoneOnly &&
    versionFilter.source === 'all' &&
    versionFilter.sort === 'newest'
      ? { items: timelineVersions, hasMore: timelineVersions.length < total }
      : undefined

  return useOptionWindow(
    optionQuery<VersionOption>(
      ['versions', resumeId, snapshotGeneration, latestId, total],
      owner,
      (id, offset, limit) =>
        listComparisonVersions(id, resumeId, offset, limit),
      0,
      seed,
    ),
  )
}
