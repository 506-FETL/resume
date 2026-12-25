export type AssistantLayoutMode = 'split' | 'drawer'

export type CanvasTabKey = 'resume' | 'board' | 'version' | 'changes'

export const ASSISTANT_LAST_CONVERSATION_STORAGE_KEY =
  'gresume:assistant:last-conversation'

export const ASSISTANT_CANVAS_STORAGE_KEY = 'gresume:assistant:canvas-open'

export const ASSISTANT_CANVAS_TAB_STORAGE_KEY = 'gresume:assistant:canvas-tab'

export const ASSISTANT_CANVAS_TAB_PINNED_STORAGE_KEY =
  'gresume:assistant:canvas-tab-pinned'

export const CANVAS_TABS = ['resume', 'board', 'version', 'changes'] as const

export const ASSISTANT_DEEP_THINKING_STORAGE_KEY =
  'gresume:assistant:deep-thinking'

export const ASSISTANT_WINTER_SCENE_STORAGE_KEY =
  'gresume:assistant:winter-scene'

export const ASSISTANT_CANVAS_WIDTH_STORAGE_KEY =
  'gresume:assistant:canvas-width'

export const CHAT_MIN_WIDTH = 360

export const CANVAS_MIN_WIDTH = 380

export const CANVAS_DEFAULT_WIDTH = 480

export const CANVAS_MAX_WIDTH = 760
