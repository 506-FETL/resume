import type {
  PromptMessage,
  StepUsage,
} from '@/modules/assistant/contracts/model-messages'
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
  messages: PromptMessage[]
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
  onUsage(usage: StepUsage): void
  onFinish(steps: number, reason: string, text: string): void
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
