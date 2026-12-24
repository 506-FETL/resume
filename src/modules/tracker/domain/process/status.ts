import type { ApplicationStatus } from '../../contracts/jobs'

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  saved: '已保存',
  applied: '已投递',
  assessment: '测评中',
  screen: '筛选中',
  written: '笔试中',
  interview: '面试中',
  offer: '已录用',
  rejected: '已结束',
}

export const ACTIVE_APPLICATION_STAGES = [
  'saved',
  'applied',
  'assessment',
  'screen',
  'written',
  'interview',
] as const

// 收藏中的岗位尚未投递，不计入公司在办流程。
export const ACTIVE_COMPANY_STATUSES: ApplicationStatus[] =
  ACTIVE_APPLICATION_STAGES.filter((status) => status !== 'saved')

export const TERMINAL_APPLICATION_STATUSES = ['offer', 'rejected'] as const

export function isTerminalStatus(
  status: ApplicationStatus,
): status is (typeof TERMINAL_APPLICATION_STATUSES)[number] {
  return TERMINAL_APPLICATION_STATUSES.some((terminal) => terminal === status)
}

// 面试之后需要显式选择结果。推进不能默认录用，也不能从终态自动重开。
export function suggestedStage(status: ApplicationStatus) {
  const index = ACTIVE_APPLICATION_STAGES.findIndex((item) => item === status)

  if (index < 0) return null

  return ACTIVE_APPLICATION_STAGES[index + 1] ?? null
}

// 保留历史漏斗与排序的正向顺序；流程图使用在办阶段与同级终态集合。
export const APPLICATION_STATUS_ORDER: ApplicationStatus[] = [
  ...ACTIVE_APPLICATION_STAGES,
  'offer',
]

export const ALL_APPLICATION_STATUSES: ApplicationStatus[] = [
  ...ACTIVE_APPLICATION_STAGES,
  ...TERMINAL_APPLICATION_STATUSES,
]
