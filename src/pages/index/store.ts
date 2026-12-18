import { create } from 'zustand'
import { loadComponent } from '@/lib/load-component'
import { preloadComponent } from '@/lib/preload-component'
import { getDashboardCloudResumes } from '@/lib/supabase/resume/dashboard-cards'
import {
  loadDashboardInsights,
  disconnectDashboardInsights,
} from './hooks/dashboard-insights/resources'
import { isOfflineResumeStoreEmpty } from '@/lib/offline-resume-manager/database'
import { getDashboardOfflineResumes } from '@/lib/offline-resume-manager/dashboard'
import useUserStore from '@/store/user'
import type { Resume } from './types'

const panels = () => import('./components/insight-cards/job-panels')

function panel<Key extends keyof Awaited<ReturnType<typeof panels>>>(
  name: Key,
) {
  return preloadComponent(loadComponent(panels, name, 'job-panels'))
}

export const jobPanels = {
  ActivityChart: panel('ActivityChart'),
  JobPriorities: panel('JobPriorities'),
  AtsTrendCard: panel('AtsTrendCard'),
  FunnelCard: panel('FunnelCard'),
}

type ResumeSource = 'cloud' | 'local'

interface ResumeResource {
  items: Resume[]
  total: number
  loading: boolean
  error: string | null
  hasLoaded: boolean
}

interface IndexStore {
  accountId: string | null
  cloud: ResumeResource
  local: ResumeResource
  openPage: () => void
  leavePage: () => void
  retrySource: (source: ResumeSource) => Promise<void>
}

const initialResource: ResumeResource = {
  items: [],
  total: 0,
  loading: true,
  error: null,
  hasLoaded: false,
}

const pending = new Map<ResumeSource, Promise<void>>()

let pageOpen = false

const useIndexStore = create<IndexStore>()((set, get) => {
  const loadSource = (source: ResumeSource) => {
    if (useUserStore.getState().authStatus === 'unknown')
      return Promise.resolve()

    const existing = pending.get(source)

    if (existing) return existing

    const task = readSource(source, get())
      .then((result) => {
        if (pending.get(source) === task)
          set({
            [source]: {
              ...result,
              loading: false,
              error: null,
              hasLoaded: true,
            },
          })
      })
      .catch(() => {
        if (pending.get(source) === task)
          set((state) => ({
            [source]: {
              ...state[source],
              loading: false,
              error:
                source === 'cloud' ? '云端简历加载失败' : '本地简历加载失败',
            },
          }))
      })
      .finally(() => {
        if (pending.get(source) === task) pending.delete(source)
      })

    pending.set(source, task)

    set((state) => ({
      [source]: { ...state[source], loading: true, error: null },
    }))

    return task
  }

  return {
    accountId: useUserStore.getState().currentUser?.id ?? null,
    cloud: initialResource,
    local: initialResource,
    openPage() {
      if (pageOpen) return

      pageOpen = true
      loadPageData()
    },
    leavePage() {
      pageOpen = false
      pending.clear()
      disconnectDashboardInsights(false)
    },
    retrySource: loadSource,
  }
})

function loadPageData() {
  const { currentUser, authStatus } = useUserStore.getState()

  if (!pageOpen || authStatus === 'unknown') return

  const { cloud, retrySource } = useIndexStore.getState()

  // 登录后与统计请求并行准备求职面板。分包失败由各卡片就地重试。
  if (currentUser)
    for (const source of Object.values(jobPanels)) source.load().catch(() => {})

  if (currentUser || !cloud.hasLoaded) retrySource('cloud')

  retrySource('local')
  loadDashboardInsights(currentUser?.id ?? null)
}

useUserStore.subscribe((state, previous) => {
  const accountId = state.currentUser?.id ?? null
  const changedAccount = accountId !== (previous.currentUser?.id ?? null)

  if (!changedAccount && state.authStatus === previous.authStatus) return

  pending.clear()
  disconnectDashboardInsights(true)

  useIndexStore.setState({
    accountId,
    cloud: initialResource,
    local: initialResource,
  })

  loadPageData()
})

async function readSource(
  source: ResumeSource,
  { accountId, local }: IndexStore,
) {
  if (source === 'local') {
    if (
      local.hasLoaded &&
      !local.error &&
      local.total === 0 &&
      (await isOfflineResumeStoreEmpty())
    )
      return { items: local.items, total: 0 }

    return getDashboardOfflineResumes()
  }
  if (!accountId) return { items: [], total: 0 }

  return getDashboardCloudResumes(accountId)
}

export default useIndexStore
