import type { ExperienceFileTurn } from '../reading/experience-file-input'
import type { ExperienceSourceReference } from '@/modules/experience/contracts/types'
import type { createSkillRuntime } from '../../skills/runtime'
import type {
  AiContextUsage,
  AiMessage,
  AiMessagePart,
} from '@/modules/assistant/contracts/types'
import type { UserContext } from '../context/build-context'
import type { ContextCompactionEvent } from '../context/context-events'
import type { AgentTool, AgentToolContext } from '../tool-registry'

export interface AgentUsage {
  input: number
  output: number
  total: number
}

export interface AgentRunOptions {
  history: AiMessage[]
  signal: AbortSignal
  thinking?: boolean
  maxSteps?: number
  context?: UserContext
  summary?: string
  conversationId?: string
  sources?: ExperienceSourceReference[]
  target?: AgentToolContext['target']
  skipCompaction?: boolean
  callbacks?: {
    onParts?: (parts: AiMessagePart[]) => void
    onUsage?: (usage: AgentUsage) => void
    onContextUsage?: (usage: AiContextUsage) => void
    onCompaction?: (event: ContextCompactionEvent) => void
  }
}

export interface AgentDependencies {
  fileAnswer?: ExperienceFileTurn
  request?: (
    request: Record<string, unknown>,
    signal?: AbortSignal,
  ) => Promise<Response>
  tools?: AgentTool[]
  skillLoaders?: Parameters<typeof createSkillRuntime>[0]['loaders']
}

export interface AgentPorts {
  createId(): string
  now(): number
  transport: import('./transport').AgentTransport
  skillLoaders: Parameters<typeof createSkillRuntime>[0]['loaders']
  fileTurn: (
    conversationId: string,
    userMessageId: string,
  ) => ExperienceFileTurn
  evidenceTools: (
    sources: ExperienceSourceReference[],
    files: ExperienceFileTurn,
  ) => AgentTool[]
  request: NonNullable<AgentDependencies['request']>
}
