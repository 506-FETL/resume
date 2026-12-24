import { streamAgent } from '@/modules/assistant/adapters/agent-transport'
import {
  loadSkill,
  readSkillResource,
} from '@/modules/assistant/adapters/skills/loader'
import { runAgent } from '@/modules/assistant/application/agent/agent-loop/run-agent'
import type { AgentPorts } from '@/modules/assistant/application/agent/agent-loop/types'

export function bindAssistantAgent(
  host: Pick<AgentPorts, 'fileTurn' | 'evidenceTools' | 'request'>,
) {
  return runAgent.bind(null, {
    ...host,
    now: () => performance.now(),
    createId: () => crypto.randomUUID(),
    transport: streamAgent,
    skillLoaders: { loadSkill, readSkillResource },
  })
}
