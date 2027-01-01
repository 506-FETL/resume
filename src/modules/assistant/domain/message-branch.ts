import type { AiMessage } from '../contracts/types'

export function messageText(message: AiMessage): string {
  return message.parts
    .filter((part) => part.type === 'text')
    .map((part) => part.text)
    .join('\n')
}
