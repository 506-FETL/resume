import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import type { AgentToolContext } from '@/modules/assistant/application/agent/tool-registry'
import {
  activeConversationId,
  resolveActiveResumeId,
  setConversationResume,
} from '@/flows/assistant/active-resume'
import { FORM_DATA_KEYS } from '@/modules/resume/contracts/fields'
import { captureResumeAccount } from '../../document-actions'

// 兼容历史 AI 调用的类型值；正式模板入口当前统一使用默认模板。
export const RESUME_TYPES: ResumeType[] = ['default', 'modern', 'simple']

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

export function normalizeResumeType(value: unknown): ResumeType {
  return RESUME_TYPES.includes(value as ResumeType)
    ? (value as ResumeType)
    : 'default'
}

// 从模型给的 sections 里挑出合法模块列，作为 resume_config 的初始内容列写入。
// 简历正文首次打开时会以 resume_config 行的这些列 seed 到 Automerge 文档，因此可直接落库。
export function pickSectionColumns(sections: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {}

  if (!sections || typeof sections !== 'object') return out

  for (const key of FORM_DATA_KEYS) {
    const value = (sections as Record<string, unknown>)[key]

    if (value !== undefined && value !== null) out[key] = value
  }

  return out
}
