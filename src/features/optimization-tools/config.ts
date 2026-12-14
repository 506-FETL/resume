import type { LucideIcon } from 'lucide-react'
import type { AdvancedToolDefinition, AdvancedToolKey } from './types'
import { BookOpenText, ListChecks, ScanText, TextSearch } from 'lucide-react'

export interface ToolVisualDefinition extends AdvancedToolDefinition {
  icon: LucideIcon
  shortTitle: string
}

export const TOOL_DEFINITIONS: ToolVisualDefinition[] = [
  {
    key: 'job-description',
    title: '职位描述比对',
    shortTitle: '职位比对',
    description: '按岗位要求查经历',
    icon: TextSearch,
  },
  {
    key: 'formatter',
    title: '批量应用建议',
    shortTitle: '批量修改',
    description: '勾选并核对检测建议',
    icon: ListChecks,
  },
  {
    key: 'ats-preview',
    title: 'ATS 预览',
    shortTitle: 'ATS 预览',
    description: '检查并导出纯文本',
    icon: ScanText,
  },
  {
    key: 'benchmark',
    title: '岗位内容参考',
    shortTitle: '岗位参考',
    description: '对照原文改写经历',
    icon: BookOpenText,
  },
]

export function getToolDefinition(toolKey: AdvancedToolKey | null) {
  return TOOL_DEFINITIONS.find((tool) => tool.key === toolKey) ?? null
}

export function formatToolError(error: unknown) {
  return error instanceof Error ? error.message : '处理失败，请稍后重试'
}
