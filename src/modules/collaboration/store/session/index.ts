import { documentPort } from '@/modules/collaboration/adapters/document-port'
import type { RichFieldMirrorUpdate } from '@/modules/collaboration/contracts/rich-text'
import { classifyLeaf } from '@/modules/resume/application/document/classify-leaf'
import { planRemoteFormSync } from '@/modules/resume/application/document/form-remote-sync'
import { buildWriteOps } from '@/modules/resume/application/document/write-plan'
import type { FormDataMap } from '@/modules/resume/contracts/fields'
import useResumeStore from '@/modules/resume/store/form'
import { registerRichTextExternalWriteHook } from '@/modules/resume/store/rich-text-hook'

import { create } from 'zustand'
import { createInitialCollaborationSessionState } from '@/modules/collaboration/domain/session'
import type { CollaborationSessionStore } from '@/modules/collaboration/contracts/session'
import { createGuestActions } from './guest/guest-actions'
import { createHostActions } from './host/host-actions'
import { cleanupSession, setPhase } from './lifecycle/lifecycle'
import { createStopAction } from './lifecycle/stop-action'
import type { SessionRuntime } from './types'

function applyRichTextMirrorUpdates(updates: RichFieldMirrorUpdate[]): void {
  const bySection = new Map<keyof FormDataMap, RichFieldMirrorUpdate[]>()

  for (const update of updates) {
    const list = bySection.get(update.sectionKey)

    if (list) list.push(update)
    else bySection.set(update.sectionKey, [update])
  }

  for (const [sectionKey, sectionUpdates] of bySection) {
    const store = useResumeStore.getState()
    const current = store[sectionKey] as Record<string, unknown>

    if (!current || typeof current !== 'object') {
      continue
    }

    let nextSection: Record<string, unknown> = { ...current }
    let changed = false

    for (const { relativePath, entryId, html } of sectionUpdates) {
      const segments = relativePath.split('.')

      if (segments.length === 1) {
        const field = segments[0]

        if (nextSection[field] !== html) {
          nextSection = { ...nextSection, [field]: html }
          changed = true
        }

        continue
      }

      if (segments.length === 3) {
        const [collectionKey, indexStr, field] = segments
        const items = nextSection[collectionKey]

        if (!Array.isArray(items)) {
          continue
        }

        const idx = entryId
          ? items.findIndex(
              (item) =>
                item &&
                typeof item === 'object' &&
                (item as { entryId?: unknown }).entryId === entryId,
            )
          : Number(indexStr)

        if (idx < 0 || idx >= items.length) {
          continue
        }

        const target = items[idx] as Record<string, unknown>

        if (target?.[field] === html) {
          continue
        }

        const nextItems = items.slice()

        nextItems[idx] = { ...target, [field]: html }
        nextSection = { ...nextSection, [collectionKey]: nextItems }
        changed = true
      }
    }

    if (!changed) {
      continue
    }

    const plan = planRemoteFormSync(
      current,
      nextSection,
      [],
      ['photo'],
      sectionKey,
    )

    if (
      plan.fieldUpdates.length === 0 &&
      plan.fieldArrayOperations.length === 0
    ) {
      continue
    }

    const ops = buildWriteOps(plan, sectionKey as string, classifyLeaf)

    store.updateFormFields(
      sectionKey,
      nextSection as unknown as FormDataMap[typeof sectionKey],
      ops,
      { skipRichTextSync: true },
    )
  }
}

function readDocument(): ReturnType<SessionRuntime['readDocument']> {
  const {
    currentResumeId,
    docManager,
    syncToSupabase,
    syncError,
    getResumeFormData,
  } = useResumeStore.getState()

  return {
    currentResumeId,
    docManager: docManager ? documentPort(docManager) : null,
    syncToSupabase,
    syncError,
    getResumeFormData,
    applyRichTextMirror: applyRichTextMirrorUpdates,
    registerExternalRichTextHook: registerRichTextExternalWriteHook,
  }
}

export const useCollaborationStore = create<CollaborationSessionStore>()((
  set,
  get,
) => {
  const runtime: SessionRuntime = {
    readDocument,
    generation: 0,
    richTextStore: null,
    unregisterRichTextExternalHook: null,
    stopLeaseMonitor: null,
    pendingGuestMembership: null,
  }

  return {
    ...createInitialCollaborationSessionState(),
    ...createHostActions(runtime, set, get),
    ...createGuestActions(runtime, set, get),
    ...createStopAction(runtime, set, get),
    markInviteAuthenticating: () => {
      setPhase(set, 'authenticating', {
        error: null,
        shareEndedByRemote: false,
      })
    },
    handleRemoteShareEnd: () => {
      const state = get()

      if (state.role !== 'guest') {
        return
      }

      cleanupSession(runtime, set, get, {
        generation: runtime.generation,
        remote: true,
      })
    },
    acknowledgeRemoteShareEnd: () => {
      if (get().shareEndedByRemote) {
        set({ shareEndedByRemote: false })
      }
    },
  }
})
