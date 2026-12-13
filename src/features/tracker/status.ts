import type { ApplicationStatus } from './types'

// 下一步日期徽标配色（按 tone）
export const NEXT_ACTION_TONE_CLASSES: Record<
  'overdue' | 'today' | 'upcoming',
  string
> = {
  overdue: 'bg-red-500/10 text-red-700 dark:text-red-400',
  today: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  upcoming: 'bg-muted text-muted-foreground',
}

// 看板列配置
export const BOARD_COLUMNS = [
  { status: 'saved' as ApplicationStatus, label: '已保存' },
  { status: 'applied' as ApplicationStatus, label: '已投递' },
  { status: 'assessment' as ApplicationStatus, label: '测评中' },
  { status: 'screen' as ApplicationStatus, label: '筛选中' },
  { status: 'written' as ApplicationStatus, label: '笔试中' },
  { status: 'interview' as ApplicationStatus, label: '面试中' },
  { status: 'offer' as ApplicationStatus, label: '已录用' },
  { status: 'rejected' as ApplicationStatus, label: '已结束' },
]

// 申请状态配置
export const APPLICATION_STATUS_CONFIG: Record<
  ApplicationStatus,
  { label: string; color: string; bgColor: string }
> = {
  saved: {
    label: '已保存',
    color: 'text-slate-600 dark:text-slate-400',
    bgColor: 'bg-slate-500/10',
  },
  applied: {
    label: '已投递',
    color: 'text-blue-700 dark:text-blue-400',
    bgColor: 'bg-blue-500/10',
  },
  assessment: {
    label: '测评中',
    color: 'text-cyan-700 dark:text-cyan-400',
    bgColor: 'bg-cyan-500/10',
  },
  screen: {
    label: '筛选中',
    color: 'text-amber-700 dark:text-amber-400',
    bgColor: 'bg-amber-500/10',
  },
  written: {
    label: '笔试中',
    color: 'text-orange-700 dark:text-orange-400',
    bgColor: 'bg-orange-500/10',
  },
  interview: {
    label: '面试中',
    color: 'text-violet-700 dark:text-violet-400',
    bgColor: 'bg-violet-500/10',
  },
  offer: {
    label: '已录用',
    color: 'text-emerald-700 dark:text-emerald-400',
    bgColor: 'bg-emerald-500/10',
  },
  rejected: {
    label: '已结束',
    color: 'text-red-700 dark:text-red-400',
    bgColor: 'bg-red-500/10',
  },
}

export const ACTIVE_APPLICATION_STAGES = [
  'saved',
  'applied',
  'assessment',
  'screen',
  'written',
  'interview',
] as const

export const TERMINAL_APPLICATION_STATUSES = ['offer', 'rejected'] as const

// 保留历史漏斗与排序的正向顺序；流程图使用在办阶段与同级终态集合。
export const APPLICATION_STATUS_ORDER: ApplicationStatus[] = [
  ...ACTIVE_APPLICATION_STAGES,
  'offer',
]
