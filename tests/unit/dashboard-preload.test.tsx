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

test('游客不预取求职图表，登录后首帧与未激活的标签复用已准备好的组件', async () => {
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
  expect(activity).toHaveBeenCalledTimes(1)
  expect(funnel).toHaveBeenCalledTimes(1)
  expect(FunnelCard.preload()).toBe(funnel.mock.results[0].value)

  await activity.mock.results[0].value

  expect(renderToStaticMarkup(<ActivityChart activity={[]} />)).toContain(
    '活跃度图表',
  )

  leavePage()
  setCurrentUser(null)
  vi.restoreAllMocks()
})
