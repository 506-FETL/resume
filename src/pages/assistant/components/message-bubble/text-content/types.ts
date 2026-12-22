import type { CitationEvidence } from '@/modules/assistant/application/agent/evidence/citation-evidence'

export interface TextPartProps {
  text: string
  animate?: boolean
  evidence?: () => CitationEvidence[]
}
