import '@/flows/assistant/tools/commands' // 注册全部业务工具（副作用）
import { bindAssistantAgent } from '@/composition/assistant/agent'
import { requestLLM } from '@/flows/model/client'
import { createEvidenceTools, createFileTurn } from '../evidence'

export const runAgent = bindAssistantAgent({
  fileTurn: createFileTurn,
  evidenceTools: createEvidenceTools,
  request: requestLLM,
})

export { getTool } from '@/modules/assistant/application/agent/tool-registry'
