import type { LucideIcon } from 'lucide-react'
import type { AdvancedToolDefinition, AdvancedToolKey } from './types'
import { ListChecks, ScanText, FilePenLine } from 'lucide-react'

export interface ToolVisualDefinition extends AdvancedToolDefinition {
  icon: LucideIcon
  shortTitle: string
}

export const TOOL_DEFINITIONS: ToolVisualDefinition[] = [
  {
    key: 'job-description',
    title: '按岗位改写',
    shortTitle: '岗位改写',
    description: '对照职位描述，修改自己的经历',
    icon: FilePenLine,
  },
  {
    key: 'formatter',
    title: '修改建议',
    shortTitle: '修改建议',
    description: '核对本次检测的修改建议',
    icon: ListChecks,
  },
  {
    key: 'ats-preview',
    title: 'ATS 预览',
    shortTitle: 'ATS 预览',
    description: '核对投递信息，导出纯文本',
    icon: ScanText,
  },
]

export function getToolDefinition(toolKey: AdvancedToolKey | null) {
  return TOOL_DEFINITIONS.find((tool) => tool.key === toolKey) ?? null
}

export function formatToolError(error: unknown) {
  return error instanceof Error ? error.message : '处理失败，请稍后重试'
}
