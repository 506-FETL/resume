import type { AssistantRunPhase } from '@/modules/assistant/contracts/run'
import type { ExperienceSourceRelation } from '@/modules/experience/contracts/types'
import type { StateCreator } from 'zustand'
import type {
  AiMessage,
  PendingMessageUpdate,
  AiReferencePart,
  AiUserReference,
} from '@/modules/assistant/contracts/types'
import { uniqueReferences } from '@/modules/assistant/application/references'

export interface AssistantSubmission {
  id: string
  conversationId: string | null
  ownerId: string
  text: string
  references: AiUserReference[]
  thinking: boolean
  createdAt: string
  targetResumeId: string | null
  sources?: ExperienceSourceRelation[]
  proposalId?: string
  status?: 'unknown'
}

export type { AssistantRunPhase } from '@/modules/assistant/contracts/run'

export interface ComposerSlice {
  composerDraft: string
  composerReferences: AiUserReference[]
  composerUploadCount: number
  composerSkillIds: string[]
  composerLibrarySources: ExperienceSourceRelation[] | null
  confirmationFeedback: string
  queuedMessages: AssistantSubmission[]
  pendingAssistantWrite: AiMessage | null
  pendingMessageUpdates: PendingMessageUpdate[]
  draftStorageFailed: boolean
  queuePaused: boolean
  runPhase: AssistantRunPhase
  sourceScopeRevision: number
  explicitPreviewResumeId: string | null
  focusComposerOnCanvasClose: boolean
  sourceViewer: {
    sourceId: string
    versionId: string
    name: string
    blockId?: string
    page?: number
    sheet?: string
    open: boolean
    returnFocus: WeakRef<HTMLElement> | null
  } | null
  openSourceViewer: (
    source: {
      sourceId: string
      versionId: string
      name: string
      blockId?: string
      page?: number
      sheet?: string
    },
    returnFocus?: HTMLElement | null,
  ) => void
  annotationTarget: Extract<AiReferencePart, { kind: 'annotation' }> | null
  setComposerDraft: (text: string) => void
  setComposerReferences: (references: AiUserReference[]) => void
  addComposerReferences: (references: AiUserReference[]) => void
  setComposerSkillIds: (ids: string[]) => void
  setConfirmationFeedback: (text: string) => void
}

export type Draft = Pick<
  ComposerSlice,
  | 'composerDraft'
  | 'composerReferences'
  | 'composerSkillIds'
  | 'composerLibrarySources'
  | 'queuedMessages'
  | 'pendingAssistantWrite'
  | 'pendingMessageUpdates'
>

export const emptyDraft = (): Draft => ({
  composerDraft: '',
  composerReferences: [],
  composerSkillIds: [],
  composerLibrarySources: null,
  queuedMessages: [],
  pendingAssistantWrite: null,
  pendingMessageUpdates: [],
})

export const createComposerSlice: StateCreator<ComposerSlice> = (set) => ({
  ...emptyDraft(),
  composerUploadCount: 0,
  confirmationFeedback: '',
  draftStorageFailed: false,
  queuePaused: true,
  runPhase: 'idle',
  sourceScopeRevision: 0,
  explicitPreviewResumeId: null,
  focusComposerOnCanvasClose: false,
  sourceViewer: null,
  openSourceViewer: (source, returnFocus) => {
    const opener = returnFocus ?? document.activeElement

    set({
      sourceViewer: {
        ...source,
        open: true,
        returnFocus: opener instanceof HTMLElement ? new WeakRef(opener) : null,
      },
    })
  },
  annotationTarget: null,
  setComposerDraft: (composerDraft) => set({ composerDraft }),
  setComposerReferences: (references) =>
    set({ composerReferences: uniqueReferences(references) }),
  addComposerReferences: (references) =>
    set((state) => ({
      composerReferences: uniqueReferences([
        ...state.composerReferences,
        ...references,
      ]),
    })),
  setComposerSkillIds: (ids) => set({ composerSkillIds: [...new Set(ids)] }),
  setConfirmationFeedback: (confirmationFeedback) =>
    set({ confirmationFeedback }),
})
