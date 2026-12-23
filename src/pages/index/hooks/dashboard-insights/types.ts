import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'
import type { WorkspaceInsights } from '@/modules/workspace/contracts/insights'

// 求职漏斗核心指标（首页统计卡数据源）
export interface DashboardFunnel {
  applied: number
  interview: number
  offer: number
  avgAtsScore: number | null
  atsResumeCount: number
  scoredResumeCount: number
}

// 聚合后的单条行动项（首页今日待办数据源）
export interface DashboardAction {
  id: string
  count: number
  label: string
  unit: '份' | '个' | '项'
  to: string
}

export interface DashboardInsights {
  funnel: DashboardFunnel
  actions: DashboardAction[]
  loading: boolean
  jobsLoading: boolean
  atsLoading: boolean
}

export interface DashboardResource<T> {
  data: T
  loading: boolean
  error: string | null
  hasLoaded: boolean
  retry: () => void
}

export type DashboardResources = {
  [K in keyof WorkspaceInsights]: DashboardResource<WorkspaceInsights[K]>
}

// 首页「最近动态」时间线事件类型
export type TimelineEventType = 'ai' | 'edit' | 'apply'

export interface TimelineEvent {
  id: string
  type: TimelineEventType
  title: string
  time: string
  timestamp: number
  to: string
}

export interface DashboardTimeline {
  events: TimelineEvent[]
  loading: boolean
}

// 求职漏斗单阶段（按当前状态分布，非历史漏斗口径）
export interface FunnelStage {
  status: ApplicationStatus
  label: string
  count: number
}

// ATS 分数趋势单点
export interface AtsTrendPoint {
  index: number
  score: number
  // 横轴显示月日，完整时间在提示中展示。
  label: string
  // tooltip 完整时间文案
  fullLabel: string
}

// 本周一至周日的单日活跃度
export interface ActivityDay {
  label: string
  date: string
  edits: number | null
  applies: number | null
  total: number
}

export interface DashboardExtras {
  funnel: FunnelStage[]
  atsTrend: AtsTrendPoint[]
  activity: ActivityDay[]
  funnelLoading: boolean
  atsTrendLoading: boolean
  activityLoading: boolean
}
