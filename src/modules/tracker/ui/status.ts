import {
  STATUS_LABELS,
  ALL_APPLICATION_STATUSES,
} from '@/modules/tracker/domain/process/status'
import type { ApplicationStatus } from '@/modules/tracker/contracts/jobs'

// 下一步日期徽标配色（按 tone）
export const NEXT_ACTION_TONE_CLASSES: Record<
  'overdue' | 'today' | 'upcoming',
  string
> = {
  overdue: 'bg-red-500/10 text-red-700 dark:text-red-400',
  today: 'bg-amber-500/10 text-amber-700 dark:text-amber-400',
  upcoming: 'bg-muted text-muted-foreground',
}

export const BOARD_COLUMNS = ALL_APPLICATION_STATUSES.map((status) => ({
  status,
  label: STATUS_LABELS[status],
}))

// 申请状态配置
export const APPLICATION_STATUS_CONFIG: Record<
  ApplicationStatus,
  { label: string; color: string; bgColor: string }
> = {
  saved: {
    label: STATUS_LABELS.saved,
    color: 'text-slate-600 dark:text-slate-400',
    bgColor: 'bg-slate-500/10',
  },
  applied: {
    label: STATUS_LABELS.applied,
    color: 'text-blue-700 dark:text-blue-400',
    bgColor: 'bg-blue-500/10',
  },
  assessment: {
    label: STATUS_LABELS.assessment,
    color: 'text-cyan-700 dark:text-cyan-400',
    bgColor: 'bg-cyan-500/10',
  },
  screen: {
    label: STATUS_LABELS.screen,
    color: 'text-amber-700 dark:text-amber-400',
    bgColor: 'bg-amber-500/10',
  },
  written: {
    label: STATUS_LABELS.written,
    color: 'text-orange-700 dark:text-orange-400',
    bgColor: 'bg-orange-500/10',
  },
  interview: {
    label: STATUS_LABELS.interview,
    color: 'text-violet-700 dark:text-violet-400',
    bgColor: 'bg-violet-500/10',
  },
  offer: {
    label: STATUS_LABELS.offer,
    color: 'text-emerald-700 dark:text-emerald-400',
    bgColor: 'bg-emerald-500/10',
  },
  rejected: {
    label: STATUS_LABELS.rejected,
    color: 'text-red-700 dark:text-red-400',
    bgColor: 'bg-red-500/10',
  },
}
