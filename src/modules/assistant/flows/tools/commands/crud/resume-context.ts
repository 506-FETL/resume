import type { AgentToolContext } from '@/modules/assistant/application/agent/tool-registry'
import {
  activeConversationId,
  resolveActiveResumeId,
  setConversationResume,
} from '@/modules/assistant/flows/active-resume'
import { captureResumeAccount } from '../../document-actions'

// 在加载简历或等待用户确认前，固定这次切换的账户、会话和原绑定。
export function captureResumeBinding(target?: AgentToolContext['target']) {
  const conversationId = target?.conversationId ?? activeConversationId()
  const expected = target ? target.resumeId : resolveActiveResumeId()
  const account = captureResumeAccount()

  const isCurrent = () =>
    account.current() &&
    (target
      ? target.ownerId === account.ownerId && target.resumeId === expected
      : activeConversationId() === conversationId)

  return async (resumeId: string) => {
    if (!isCurrent()) throw new Error('会话已切换，请重新选择简历。')

    if (conversationId)
      await setConversationResume(conversationId, resumeId, expected, isCurrent)

    if (target) target.resumeId = resumeId

    return activeConversationId() === conversationId && account.current()
  }
}
