import type { CitationEvidence } from '@/lib/ai/agent/evidence/citation-evidence'

export interface TextPartProps {
  text: string
  animate?: boolean
  evidence?: () => CitationEvidence[]
}
