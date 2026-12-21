// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import useIndexStore, { jobPanels } from '@/pages/index/store'
import useUserStore from '@/store/user'
import {
  ActivityChart,
  FunnelCard,
} from '@/pages/index/components/insight-cards/deferred'
import { loadDashboardInsights } from '@/pages/index/hooks/dashboard-insights/resources'

vi.mock('@/lib/offline-resume-manager/dashboard', () => ({
  getDashboardOfflineResumes: async () => ({ items: [], total: 0 }),
}))

vi.mock('@/lib/supabase/resume/dashboard-cards', () => ({
  getDashboardCloudResumes: async () => ({ items: [], total: 0 }),
}))

vi.mock('@/pages/index/hooks/dashboard-insights/resources', () => ({
  loadDashboardInsights: vi.fn(),
  disconnectDashboardInsights: vi.fn(),
}))

vi.mock('@/pages/index/components/insight-cards/job-panels', () => ({
  ActivityChart: () => <span>活跃度图表</span>,
  JobPriorities: () => null,
  AtsTrendCard: () => null,
  FunnelCard: () => null,
}))

test('游客和登录事件均不预取求职图表，激活后复用同一分包', async () => {
  const { openPage, leavePage } = useIndexStore.getState()
  const { setCurrentUser } = useUserStore.getState()
  const activity = vi.spyOn(jobPanels.ActivityChart, 'load')
  const funnel = vi.spyOn(jobPanels.FunnelCard, 'load')

  openPage()
  setCurrentUser(null)
  expect(activity).not.toHaveBeenCalled()
  expect(funnel).not.toHaveBeenCalled()

  setCurrentUser({
    id: 'candidate',
    aud: 'authenticated',
    created_at: '2026-12-01',
    app_metadata: {},
    user_metadata: {},
  })

  expect(loadDashboardInsights).toHaveBeenCalledWith('candidate')
  expect(activity).not.toHaveBeenCalled()
  expect(funnel).not.toHaveBeenCalled()

  const loaded = await ActivityChart.preload()

  expect(jobPanels.ActivityChart.ready).toBe(loaded.default)
  expect(funnel).not.toHaveBeenCalled()

  const first = FunnelCard.preload()

  expect(FunnelCard.preload()).toBe(first)
  await first

  expect(renderToStaticMarkup(<ActivityChart activity={[]} />)).toContain(
    '活跃度图表',
  )

  leavePage()
  setCurrentUser(null)
  vi.restoreAllMocks()
})
