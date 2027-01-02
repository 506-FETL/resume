import '@/modules/assistant/flows/tools/commands' // 注册全部业务工具（副作用）
import { bindAssistantAgent } from '@/modules/assistant/application/agent/create-agent'
import { createTurnRequest } from '@/modules/model/flows/client'
import { createEvidenceTools, createFileTurn } from '../evidence'

export const runAgent = bindAssistantAgent({
  fileTurn: createFileTurn,
  evidenceTools: createEvidenceTools,
  createTurnRequest,
})

export { getTool } from '@/modules/assistant/application/agent/tool-registry'
