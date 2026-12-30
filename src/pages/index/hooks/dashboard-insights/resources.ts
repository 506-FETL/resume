import { skipToken, useQuery } from '@tanstack/react-query'
import { workspaceQueryClient as client } from '@/lib/data/query-client'
import { useUserStore } from '@/modules/identity/store/account'
import type {
  WorkspaceInsights,
  WorkspaceSection,
} from '@/modules/workspace/contracts/insights'
import { WorkspaceReadError } from '@/modules/workspace/contracts/read-error'
import {
  sections,
  subscribeWorkspaceChanges,
} from '@/modules/workspace/adapters/changes'
import { workspaceQueries } from '@/modules/workspace/adapters/insights-service'
import { localDateKey } from '@/modules/workspace/domain/week'
import { guestResources } from './jobs'
import type { DashboardResources, DashboardResource } from './types'

const root = 'workspace-insights'

let active:
  | {
      owner: string
      load: (section: WorkspaceSection) => void
      stop: () => void
    }
  | undefined

export function loadDashboardInsights(owner: string | null) {
  active?.stop()
  active = undefined

  if (!owner) return

  let today: string | undefined
  let midnight: ReturnType<typeof setTimeout>
  const changed = new Set<WorkspaceSection>()
  let flush: ReturnType<typeof setTimeout> | undefined

  const load = (keys: Iterable<WorkspaceSection>) => {
    const now = new Date()
    const requested = new Set(keys)

    // 跨日后的第一轮更新同时刷新今日跟进及两组周统计。
    const date = localDateKey(now)

    if (today !== date) {
      if (today) {
        for (const key of ['jobs', 'weeklyEdits'] as const) {
          client.cancelQueries({ queryKey: [root, owner, key] })
          requested.add(key)
        }
      }

      today = date
      clearTimeout(midnight)

      midnight = setTimeout(
        refreshDay,
        new Date(now).setHours(24, 0, 0, 0) - now.getTime(),
      )
    }

    if (!requested.size) return

    const batch = workspaceQueries(owner, now)

    for (const section of requested)
      client.prefetchQuery({
        queryKey: [root, owner, section],
        staleTime: 0,
        networkMode: 'always',
        queryFn: async () => {
          try {
            return await batch[section]()
          } catch (error) {
            // 撤权时清空旧数据，临时失败时保留上次成功结果。
            if (
              error instanceof WorkspaceReadError &&
              error.reason === 'denied'
            )
              return null

            throw error
          }
        },
      })
  }

  function refreshDay() {
    if (!document.hidden) load([])
  }

  load(sections)
  document.addEventListener('visibilitychange', refreshDay)
  window.addEventListener('focus', refreshDay)

  const off = subscribeWorkspaceChanges((id, keys) => {
    if (id !== owner) return

    for (const section of keys) {
      client.cancelQueries({ queryKey: [root, owner, section] })
      changed.add(section)
    }

    flush ??= setTimeout(() => {
      flush = undefined
      load(changed)
      changed.clear()
    }, 0)
  })

  active = {
    owner,
    load: (section) => load([section]),
    stop() {
      off()
      document.removeEventListener('visibilitychange', refreshDay)
      window.removeEventListener('focus', refreshDay)
      clearTimeout(midnight)
      clearTimeout(flush)
    },
  }
}

export function disconnectDashboardInsights(clearData: boolean) {
  active?.stop()
  active = undefined

  if (clearData) client.removeQueries({ queryKey: [root] })
  else client.cancelQueries({ queryKey: [root] })
}

function useSection<K extends WorkspaceSection>(
  owner: string | null | undefined,
  section: K,
): DashboardResource<WorkspaceInsights[K]> {
  const anonymous = owner === null

  // 路由进入时已发起本轮合批读取，组件只订阅结果和重试当前项。
  const query = useQuery<WorkspaceInsights[K] | null>(
    {
      queryKey: [root, owner, section],
      queryFn: skipToken,
    },
    client,
  )

  const data = owner ? query.data : undefined
  const failed = !!owner && (query.isError || data === null)

  return {
    data: data ?? guestResources[section].data,
    error: failed ? '加载失败' : null,
    loading:
      !anonymous && (query.isFetching || (!failed && data === undefined)),
    hasLoaded: anonymous || data != null,
    retry: () => {
      if (active && active.owner === owner) active.load(section)
    },
  }
}

export function useDashboardResources(): DashboardResources {
  const owner = useUserStore((state) =>
    state.authStatus === 'anonymous' ? null : state.currentUser?.id,
  )

  return {
    jobs: useSection(owner, 'jobs'),
    ats: useSection(owner, 'ats'),
    trend: useSection(owner, 'trend'),
    versions: useSection(owner, 'versions'),
    weeklyEdits: useSection(owner, 'weeklyEdits'),
  }
}
