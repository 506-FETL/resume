import type {
  LatestHistoryVersion,
  ResumeHistoryVersionListItem as Version,
} from '@/modules/resume/contracts/history'
import { HISTORY_PAGE_SIZE } from '@/modules/resume/contracts/history-list'
import { matchesVersionFilter } from '../../filter'
import type { Get, HistoryRuntime, Set, TimelinePage } from './types'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { pageKey, timelineKey } from './queries'
import { mergeVersions, visiblePage } from './timeline'

type Change = {
  before?: Version
  after?: Version[]
  latest?: LatestHistoryVersion
}

export function reconcileVersion(
  runtime: HistoryRuntime,
  set: Set,
  get: Get,
  { before, after = [], latest }: Change,
) {
  const state = get()
  const { versionFilter: filter, versionPage: page } = state
  const queryKey = timelineKey(runtime, state.resumeId)
  const key = [...queryKey, pageKey(filter, page)]
  const visible = client.getQueryData<TimelinePage>(key)

  // 不为未显示的筛选维护页边界，下次打开时按实际排序取数。
  client.removeQueries({ queryKey })

  const total =
    state.versionTotal === null
      ? null
      : state.versionTotal + after.length - Number(!!before)

  const deletingLatest = !after.length && before?.id === state.latestVersion?.id
  const currentLatest = deletingLatest ? null : (latest ?? state.latestVersion)

  const versions = after.length
    ? mergeVersions(state.versions, after)
    : state.versions.filter((item) => item.id !== before?.id)

  set({
    versions,
    latestVersion: currentLatest,
    versionTotal: total,
    versionSummaryReady:
      state.versionSummaryReady && (!total || !!currentLatest),
  })

  // 首页能直接应用写入回执。非首页、删除缺位和最新版本未知交给原查询。
  if (visible && page === 0 && (!total || currentLatest)) {
    const was = !!before && matchesVersionFilter(before, filter)
    const matches = after.filter((item) => matchesVersionFilter(item, filter))
    const matching = visible.total + matches.length - Number(was)
    const items = visible.items.filter((item) => item.id !== before?.id)

    items.push(...matches)

    if (items.length >= Math.min(matching, HISTORY_PAGE_SIZE)) {
      const direction = filter.sort === 'newest' ? -1 : 1

      items.sort((a, b) => direction * (a.version_no - b.version_no))

      const updated = {
        ...visible,
        items: items.slice(0, HISTORY_PAGE_SIZE),
        total: matching,
        latest: currentLatest,
      }

      client.setQueryData(key, updated)
      set(visiblePage(updated))

      return
    }
  }

  if (before)
    set({
      timelineVersions: state.timelineVersions.filter(
        (item) => item.id !== before.id,
      ),
    })

  get().showVersionPage(filter, page)
}
