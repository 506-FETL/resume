import isEqual from 'es-toolkit/compat/isEqual'
import type { AiMessage, AiMessagePart } from '../../contracts/types'
import {
  FORM_DATA_KEYS,
  type ORDERType,
} from '@/modules/resume/contracts/fields'

type Call = Extract<AiMessagePart, { type: 'tool-call' }>

export interface RecordedEdit {
  id: string
  resumeId: string
  sectionKey: string
  before: unknown
  after: unknown
}

interface HistoryActions {
  messages(): AiMessage[]
  apply(
    id: string,
    key: ORDERType,
    change: { expected: unknown; next: unknown },
  ): Promise<void>
  recordEvidence(
    id: string,
    key: ORDERType,
    after: unknown,
    before: unknown,
  ): Promise<void>
  save(message: AiMessage, basis: Call): Promise<boolean>
}

function matchRecordedEdit(
  messages: AiMessage[],
  edit: RecordedEdit,
  undo: boolean,
) {
  const matches = messages.flatMap((message) =>
    message.parts.flatMap((part) =>
      part.type === 'tool-call' && part.toolCallId === edit.id
        ? [{ message, part }]
        : [],
    ),
  )

  const match = matches[0]
  const result = match?.part.result
  const key = FORM_DATA_KEYS.find((name) => name === edit.sectionKey)

  if (
    !key ||
    matches.length !== 1 ||
    match.message.role !== 'assistant' ||
    match.part.toolName !== 'update_current_resume_field' ||
    match.part.state !== 'result' ||
    Boolean(match.part.undone) === undo ||
    !result ||
    typeof result !== 'object' ||
    ('resumeId' in result ? result.resumeId : match.part.targetResumeId) !==
      edit.resumeId ||
    !('sectionKey' in result) ||
    result.sectionKey !== key ||
    !('before' in result && 'after' in result) ||
    !isEqual(result.before, edit.before) ||
    !isEqual(result.after, edit.after)
  )
    throw new Error('原修改已变化，请重新打开变更记录核对。')

  return { ...match, key }
}

// 撤销按逆序，重做按原序。每条正文确认后才保存标记，未确认时不越过依赖继续执行。
export async function replayRecordedEdits(
  selected: RecordedEdit[],
  undo: boolean,
  actions: HistoryActions,
) {
  const completed: string[] = []

  for (const edit of undo ? [...selected].reverse() : selected) {
    let applied = false

    try {
      const { message, part, key } = matchRecordedEdit(
        actions.messages(),
        edit,
        undo,
      )

      const expected = undo ? edit.after : edit.before
      const next = undo ? edit.before : edit.after

      await actions.apply(edit.resumeId, key, { expected, next })
      applied = true

      if (!undo)
        await actions.recordEvidence(edit.resumeId, key, next, expected)

      const saved = await actions.save(
        {
          ...message,
          parts: message.parts.map((item) =>
            item === part ? { ...item, undone: undo } : item,
          ),
        },
        part,
      )

      if (!saved) return { completed, stopped: edit.id, applied }

      completed.push(edit.id)
    } catch (error) {
      return { completed, stopped: edit.id, applied, error }
    }
  }

  return { completed }
}
