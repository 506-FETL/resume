import type { LanguageModelUsage, ModelMessage } from 'ai'
import type {
  AiSkillActivity,
  AiMessagePart,
} from '@/modules/assistant/contracts/types'
import type { AgentTool } from '../tool-registry'

interface StreamEvents {
  activity(value: AiSkillActivity): void
  confirming(toolCallId: string): void
}

interface PreparedTurn {
  messages: ModelMessage[]
  tools: AgentTool[]
  execute(
    tool: AgentTool,
    input: Record<string, unknown>,
    callId: string,
  ): Promise<unknown>
  request(
    payload: Record<string, unknown> & { messages: unknown[] },
    signal: AbortSignal,
  ): Promise<Response>
  prepareStep(input: {
    messages: ModelMessage[]
  }): Promise<{ messages: ModelMessage[] }>
  onUsage(usage: LanguageModelUsage): void
  onFinish(steps: number, reason: string): void
}

export type AgentTransport = (run: {
  signal: AbortSignal
  maxSteps: number
  model: string
  maxOutputTokens: number
  thinking: boolean
  onError(error: unknown): string
  onReadError(error: unknown): void
  prepare(events: StreamEvents): Promise<PreparedTurn>
}) => AsyncIterable<AiMessagePart[]>
