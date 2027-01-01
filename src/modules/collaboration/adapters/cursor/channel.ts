import type { CursorEventPayload } from './types'

export function createCursorPayload(options: {
  position: CursorEventPayload['position']
  viewport?: CursorEventPayload['viewport']
  userId: number
  username: string
  color: string
}): CursorEventPayload {
  const { position, viewport, userId, username, color } = options

  return {
    position,
    viewport,
    user: {
      id: userId,
      name: username,
    },
    color,
    timestamp: Date.now(),
  }
}
