import '@/flows/assistant/tools/commands' // 注册全部业务工具（副作用）

import {
  runAgent as run,
  type AgentRunOptions,
  type AgentDependencies,
} from '@/modules/assistant/application/agent/agent-loop'
import { createEvidenceTools, createFileTurn } from '../evidence'
import { streamAgent } from '@/modules/assistant/adapters/agent-transport'
import * as skillLoaders from '@/modules/assistant/adapters/skills/loader'
import { requestLLM } from '@/flows/model/client'

export type {
  AgentDependencies,
  AgentRunOptions,
  AgentUsage,
} from '@/modules/assistant/application/agent/agent-loop'

export function runAgent(
  options: AgentRunOptions,
  dependencies?: AgentDependencies,
) {
  return run(
    {
      transport: streamAgent,
      skillLoaders,
      fileTurn: createFileTurn,
      evidenceTools: createEvidenceTools,
      request: requestLLM,
    },
    options,
    dependencies,
  )
}

export * from '@/flows/assistant/user-context'

export * from '@/modules/assistant/application/agent/tool-registry'
