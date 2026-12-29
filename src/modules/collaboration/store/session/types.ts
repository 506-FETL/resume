import type { SessionDocumentPort } from '@/modules/collaboration/contracts/document'
import type {
  RichFieldMirrorUpdate,
  RichTextSessionStore,
} from '@/modules/collaboration/contracts/rich-text'
import type { CollaborationProtocolVersion } from '@/modules/collaboration/contracts/session'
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

export interface ActiveHostStartOperation {
  resumeId: string
  userId: string
  promise: Promise<void>
}

export interface GuestMembershipIdentity {
  sessionId: string
  resumeId: string
  protocolVersion?: CollaborationProtocolVersion
  memberLeaseId?: string
}

export interface PendingGuestMembership extends GuestMembershipIdentity {
  generation: number
  memberLeaseId: string
}

export interface PendingHostAttempt {
  sessionId: string
  resumeId: string
  userId: string
  ownerGeneration: number
  status: 'active' | 'rolling_back' | 'retryable'
}

export type PendingHostAttemptIdentity = Omit<
  PendingHostAttempt,
  'ownerGeneration' | 'status'
>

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
  pendingGuestMembership: PendingGuestMembership | null
}

export interface HostStartRuntime {
  pendingAttempt: PendingHostAttempt | null
  activeOperation: ActiveHostStartOperation | null
}
