import { backgroundFailure } from '@/lib/diagnostics'
import { isOfflineResumeId } from '@/modules/resume/contracts/identity'
import { WorkspaceReadError } from '@/modules/workspace/contracts/read-error'
import { showOpeningCards } from './opening-cards'
import { create } from 'zustand'
import { loadComponent } from '@/lib/loading/load-component'
import { preloadComponent } from '@/lib/loading/preload-component'
import { getDashboardCloudResumes } from '@/modules/workspace/adapters/insights-service'
import { isOfflineResumeStoreEmpty } from '@/modules/resume/adapters/indexeddb/offline-storage'
import { getDashboardOfflineResumes } from '@/modules/resume/adapters/indexeddb/dashboard'
import useUserStore from '@/modules/identity/store'
import type { Resume } from './types'
import { clearRecentCards } from '@/modules/resume/library/application/recent-cards'
import { subscribeResumeReadChanges } from '@/modules/resume/application/read-events'
import { readDashboardCards, rememberDashboardCards } from './recent-cards'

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

let insights: typeof import('./hooks/dashboard-insights/resources') | undefined
let pageOpen = false
let cloudChanged = false

const useIndexStore = create<IndexStore>()((set, get) => {
  const loadSource = (source: ResumeSource) => {
    if (useUserStore.getState().authStatus === 'unknown')
      return Promise.resolve()

    const existing = pending.get(source)

    if (existing) return existing

    const { accountId, cloud } = get()
    const owner = source === 'cloud' ? accountId : null

    const task = readSource(source, get())
      .then((result) => {
        if (pending.get(source) !== task) return

        if (owner) rememberDashboardCards(owner, result.items)

        set({
          [source]: {
            ...result,
            loading: false,
            error: null,
            hasLoaded: true,
          },
        })
      })
      .catch((error) => {
        if (pending.get(source) !== task) return

        const revoked =
          owner &&
          error instanceof WorkspaceReadError &&
          error.reason === 'denied'

        if (revoked) clearRecentCards()

        set((state) => ({
          [source]: {
            ...(revoked ? initialResource : state[source]),
            loading: false,
            error: source === 'cloud' ? '云端简历加载失败' : '本地简历加载失败',
          },
        }))
      })
      .finally(() => {
        if (pending.get(source) === task) pending.delete(source)
      })

    pending.set(source, task)

    // 摘要可用于编辑和可见卡片预览，只有真实列表能确认总数和空库。
    const cached =
      owner && !cloud.hasLoaded ? readDashboardCards(owner) : undefined

    // 已有同账号卡片时，概览会展示本周活动。等统计返回才开始下载会与纸页争用带宽。
    if (owner && (cached ?? cloud.items).length)
      jobPanels.ActivityChart.load().catch(backgroundFailure.script)

    set((state) => ({
      [source]: {
        ...state[source],
        items: cached ?? state[source].items,
        loading: true,
        error: null,
      },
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

      if (cloudChanged) {
        set({ cloud: initialResource })
        cloudChanged = false
      }

      loadPageData()
    },
    leavePage() {
      pageOpen = false
      pending.clear()
      insights?.disconnectDashboardInsights(false)
    },
    retrySource: loadSource,
  }
})

function loadPageData() {
  const { currentUser, authStatus } = useUserStore.getState()

  if (!pageOpen || authStatus === 'unknown') return

  const { cloud, retrySource } = useIndexStore.getState()

  if (currentUser || !cloud.hasLoaded) retrySource('cloud')

  retrySource('local')

  if (currentUser) {
    import('./hooks/dashboard-insights/resources')
      .then((module) => {
        if (!pageOpen || useIndexStore.getState().accountId !== currentUser.id)
          return

        insights = module
        insights.loadDashboardInsights(currentUser.id)
      })
      .catch(backgroundFailure.script)
  }
}

useUserStore.subscribe((state, previous) => {
  const accountId = state.currentUser?.id ?? null
  const changedAccount = accountId !== (previous.currentUser?.id ?? null)

  if (!changedAccount && state.authStatus === previous.authStatus) return

  pending.clear()
  cloudChanged = false
  insights?.disconnectDashboardInsights(true)

  useIndexStore.setState({
    accountId,
    cloud: initialResource,
    local: initialResource,
  })

  loadPageData()
})

if (
  typeof document !== 'undefined' &&
  document.getElementById('workspace-opening')
) {
  const unsubscribe = useIndexStore.subscribe(
    ({ accountId, cloud, local }, previous) => {
      if (!document.getElementById('workspace-opening')) return unsubscribe()
      if (
        accountId !== previous.accountId ||
        cloud.items !== previous.cloud.items ||
        local.items !== previous.local.items
      )
        showOpeningCards(accountId, cloud.items, local.items)
    },
  )
}

subscribeResumeReadChanges((id, receipt) => {
  if (isOfflineResumeId(id)) return
  if (receipt && receipt.owner !== useIndexStore.getState().accountId) return

  pending.delete('cloud')

  if (cloudChanged) return

  cloudChanged = true

  if (!pageOpen) return

  // 切到编辑器的创建回执不重拉即将卸载的首页。已回页的迟到保存需要核对新版本。
  setTimeout(() => {
    if (!cloudChanged || !pageOpen) return

    cloudChanged = false
    useIndexStore.getState().retrySource('cloud')
  }, 0)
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
