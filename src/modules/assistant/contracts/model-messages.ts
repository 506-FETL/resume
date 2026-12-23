type ToolResult<Output> = {
  type: 'tool-result'
  toolName: string
  toolCallId: string
  output: Output
}

export type AssistantPromptPart =
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string }
  | { type: 'tool-call'; toolName: string; toolCallId: string; input: unknown }

export type SummaryMessage = { role: 'user'; content: string }

export type PromptMessage =
  | { role: 'system'; content: string }
  | SummaryMessage
  | { role: 'assistant'; content: string | AssistantPromptPart[] }
  | { role: 'tool'; content: ToolResult<{ type: 'text'; value: string }>[] }

// 上下文压缩只检查工具结果，透传其余内容，保留供应商扩展与多模态附件。
export type ContextMessage =
  | { role: 'system' | 'user' | 'assistant'; content: unknown }
  | {
      role: 'tool'
      content: (ToolResult<unknown> | { type: 'tool-approval-response' })[]
    }

export interface StepUsage {
  inputTokens?: number
  outputTokens?: number
  totalTokens?: number
  reported: {
    inputTokens?: number
    outputTokens?: number
    reasoningTokens?: number
  }
}
