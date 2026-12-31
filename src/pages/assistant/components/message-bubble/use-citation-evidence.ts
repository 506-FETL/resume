import { useConversationMessages } from '../../hooks/conversation/conversation-reads'
import { useMemo } from 'react'
import type { AiMessage } from '@/modules/assistant/contracts/types'
import {
  collectCitationEvidence,
  collectPreviousCitationEvidence,
  type CitationEvidence,
} from '@/modules/assistant/application/agent/evidence/citation-evidence'
import useUserStore from '@/modules/identity/store'

export function useCitationEvidence({
  id,
  conversationId,
  role,
  parts,
}: AiMessage) {
  const messages = useConversationMessages().data?.messages
  const history = role === 'assistant' ? messages : null

  const ownerId = useUserStore((state) => state.currentUser?.id ?? '')

  const readHistory = useMemo(() => {
    let evidence: CitationEvidence[] | undefined

    return () =>
      (evidence ??= history
        ? collectPreviousCitationEvidence(id, conversationId, history, ownerId)
        : [])
  }, [id, conversationId, history, ownerId])

  // Markdown 渲染出实际出处时才核对证据，普通文本与思考增量不用扫描旧工具结果。
  return useMemo(() => {
    let evidence: CitationEvidence[] | undefined

    return () =>
      (evidence ??= [...readHistory(), ...collectCitationEvidence(parts)])
  }, [readHistory, parts])
}
