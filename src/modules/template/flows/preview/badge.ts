// 简历卡片徽标语义配色
// 与 tracker/const.ts 的 STAGE_STATUS_COLORS 风格一致，附带暗色模式变体。
export type ResumeBadgeTone = 'cloud' | 'local' | 'failed' | 'variant'

export const RESUME_BADGE_COLORS: Record<ResumeBadgeTone, string> = {
  cloud:
    'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-300',
  local:
    'border-gray-200 bg-gray-50 text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300',
  failed:
    'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300',
  variant:
    'border-purple-200 bg-purple-50 text-purple-700 dark:border-purple-900 dark:bg-purple-950 dark:text-purple-300',
}
