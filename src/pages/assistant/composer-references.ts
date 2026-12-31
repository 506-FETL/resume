import {
  parseLegacyReferences,
  referenceLabel,
} from '@/modules/assistant/application/references'

export function readableMessageText(text: string) {
  const draft = parseLegacyReferences(text)
  const labels = draft.references.map(referenceLabel)

  return [...labels, draft.text].filter(Boolean).join('\n')
}

export function readableConversationTitle(title: string) {
  const draft = parseLegacyReferences(title)

  if (draft.references.length > 0) {
    return draft.text.trim() || referenceLabel(draft.references[0])
  }

  // 历史标题可能在内部标识处被截断，只适配这个确切的旧格式。
  const truncated = /^【参考简历：([^\n]+?)\(resumeId=[\w-]*$/.exec(title)

  return truncated ? `简历：${truncated[1]}` : title
}
