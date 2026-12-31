import type { CollaborationRoom, CursorEventPayload } from '../../contracts/ui'

export type {
  CursorPosition,
  CursorViewport,
  CursorUserInfo,
  CursorEventPayload,
} from '../../contracts/ui'

export type RealtimeCursorMap = Record<string, CursorEventPayload>

export interface UseRealtimeCursorsOptions {
  room: CollaborationRoom
  username: string
  color: string
  throttleMs: number
}

export interface UseRealtimeCursorsReturn {
  cursors: RealtimeCursorMap
}
