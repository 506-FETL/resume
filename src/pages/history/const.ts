import type { ResumeVersionSourceType } from '@/modules/resume/contracts/history'

export const SOURCE_META: Record<ResumeVersionSourceType, { label: string }> = {
  manual: { label: '手动保存' },
  autosave: { label: '自动保存' },
  restore: { label: '恢复后生成' },
  ai_optimize: { label: 'AI 优化' },
  import: { label: '导入版本' },
}
