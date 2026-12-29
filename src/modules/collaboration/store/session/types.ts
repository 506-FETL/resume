import type { SessionDocumentPort } from '@/modules/collaboration/contracts/document'
import type {
  RichFieldMirrorUpdate,
  RichTextSessionStore,
} from '@/modules/collaboration/contracts/rich-text'
import type { FormDataMap } from '@/modules/resume/contracts/fields'

export interface CleanupSessionOptions {
  generation: number
  remote: boolean
  error?: string
}

export interface ActiveStopOperation {
  generation: number
  sessionId: string
  promise: Promise<void>
}

export interface SessionDocument {
  docManager: SessionDocumentPort | null
  currentResumeId: string | null
  syncToSupabase: () => Promise<void>
  syncError: string | null
  getResumeFormData: () => FormDataMap
  applyRichTextMirror?: (updates: RichFieldMirrorUpdate[]) => void
  registerExternalRichTextHook?: (
    hook: <K extends keyof FormDataMap>(
      resumeId: string | null,
      sectionKey: K,
      prevSection: FormDataMap[K],
      nextSection: FormDataMap[K],
    ) => void,
  ) => () => void
}

export interface SessionRuntime {
  readDocument: () => SessionDocument
  generation: number
  richTextStore: RichTextSessionStore | null
  unregisterRichTextExternalHook?: (() => void) | null
  stopLeaseMonitor: (() => void) | null
}
