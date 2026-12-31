import type { FontConfigType } from '@/modules/resume/contracts/schema/config/font'
import type { ORDERType } from '@/modules/resume/contracts/fields'
import type { SpacingConfigType } from '@/modules/resume/contracts/schema/config/spacing'
import type { ThemeConfigType } from '@/modules/resume/contracts/schema/config/theme'

export interface RemoteUserUIState {
  userId: number
  userName: string
  color: string
  drawerOpen: boolean
  activeTabId: ORDERType | null
}

export interface UIStateBroadcastPayload {
  type: 'ui-state-update'
  userId: number
  userName: string
  color: string
  state: {
    drawerOpen: boolean
    activeTabId: ORDERType | null
  }
  timestamp: number
}

export type UIAction =
  | { kind: 'drawer-toggle'; open: boolean }
  | { kind: 'tab-switch'; tabId: ORDERType }
  | { kind: 'section-toggle'; tabId: ORDERType; open: boolean }
  | { kind: 'scroll'; position: number; target: 'window' | 'preview' }
  | { kind: 'config-spacing'; data: Partial<SpacingConfigType> }
  | { kind: 'config-font'; data: Partial<FontConfigType> }
  | { kind: 'config-theme'; data: Partial<ThemeConfigType> }

export interface UIActionBroadcastPayload {
  type: 'ui-action'
  action: UIAction
  userId: number
  userName: string
  color: string
  timestamp: number
}

export interface CollaborationUIIdentity {
  userId: number
  userName: string
  color: string
}

export interface CollaborationUIChannel {
  sendState(state: UIStateBroadcastPayload['state']): void
  sendAction(action: UIAction): void
  close(): void
}

export interface CursorPosition {
  x: number
  y: number
}

export interface CursorViewport {
  width: number
  height: number
}

export interface CursorUserInfo {
  id: number
  name: string
}

export interface CursorEventPayload {
  position: CursorPosition
  viewport?: CursorViewport
  user: CursorUserInfo
  color: string
  timestamp: number
}

export interface CollaborationRoom {
  id: number
  send(message: { event: string; payload: object }): void
  cursor?: {
    move(payload: CursorEventPayload): void
    join(): void
    leave(id: number): void
  }
  ui?: {
    state(payload: UIStateBroadcastPayload): void
    action(payload: UIActionBroadcastPayload): void
    join(): void
    leave(id: number): void
  }
}
