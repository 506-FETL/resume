import type { AiMessage, AiMessagePart } from '../../../contracts/types'

export const source = {
  sourceId: '33333333-3333-4333-8333-333333333333',
  versionId: '44444444-4444-4444-a444-444444444444',
  name: '项目经历',
}

export const relation = {
  ...source,
  currentVersionId: source.versionId,
  updatedAt: '2026-10-01',
}

export const block = {
  id: 'f1-b0003',
  start: 0,
  end: 4,
  text: '组件维护',
  page: 2,
}

export function message(
  id: string,
  parts: AiMessagePart[],
  role: AiMessage['role'] = 'assistant',
): AiMessage {
  return {
    id,
    parts,
    role,
    userId: 'owner',
    conversationId: 'thread',
    createdAt: '2026-10-01T00:00:00.000Z',
  }
}

export function call(
  toolName: string,
  result: unknown,
  step = 1,
): Extract<AiMessagePart, { type: 'tool-call' }> {
  return {
    type: 'tool-call',
    toolCallId: 'call-' + step,
    step,
    toolName,
    args: {},
    result,
    state: 'result',
  }
}
