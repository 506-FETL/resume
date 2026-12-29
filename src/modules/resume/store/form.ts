import {
  type FormDataMap,
  type ORDERType,
  type VisibilityItemsType,
  DEFAULT_ORDER,
} from '@/modules/resume/contracts/fields'
import type { DocumentSlice } from './slices/document'
import type { SyncSlice } from './slices/sync'
import type { WriteOp } from '@/modules/resume/application/document/write-plan'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import type { ResumeAppearancePatch } from '@/modules/resume/contracts/schema/config/appearance'
import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'
import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'
import type { ResumeSnapshot } from '@/modules/resume/contracts/history'
import { create } from 'zustand'
import { DEFAULT_VISIBILITY } from '@/modules/resume/contracts/schema/visibility'
import { RESUME_FORM_DEFAULTS } from '@/modules/resume/contracts/schema/normalize'
import useResumeConfigStore, { registerResumeConfigPersistence } from './config'
import { readFormData } from '@/modules/resume/domain/fields'
import { applyPatch } from './helpers'
import { isEntryCollection } from '@/modules/resume/contracts/schema/entry-id'
import { planRemoteFormSync } from '@/modules/resume/application/document/form-remote-sync'
import { buildWriteOps } from '@/modules/resume/application/document/write-plan'
import { classifyLeaf } from '@/modules/resume/application/document/classify-leaf'
import { sanitizeDeep } from '@/modules/resume/contracts/schema/normalize'
import {
  applyResumeChange,
  ensureSection,
  getPersistedSnapshot,
} from './helpers/sync-service'
import { createDocumentSlice } from './slices/document'
import { createSyncSlice } from './slices/sync'
import { notifyRichTextExternalWrite } from './rich-text-hook'

interface FormSlice extends FormDataMap {
  activeTabId: ORDERType
  openSections: ORDERType[]
  order: ORDERType[]
  visibility: Record<VisibilityItemsType, boolean>
  type: ResumeType
  templateBinding?: ResumeTemplateBinding

  toggleVisibility: (id: VisibilityItemsType) => void
  changeType: (type: ResumeType) => void
  setTemplateBinding: (binding: ResumeTemplateBinding) => void
  getVisibility: (id: VisibilityItemsType) => boolean
  setVisibility: (id: VisibilityItemsType, isHidden: boolean) => void
  updateActiveTabId: (newActiveTab: ORDERType) => void
  setSectionOpen: (id: ORDERType, open: boolean) => void
  getResumeFormData: () => FormDataMap
  getPersistedSnapshot: () => PersistedResumeSnapshot
  getHistoryRestoreSource: () => {
    snapshot: ResumeSnapshot
    updatedAt: string | null
  }
  updateForm: <K extends keyof FormDataMap>(
    key: K,
    data: Partial<FormDataMap[K]>,
  ) => void
  updateFormFields: <K extends keyof FormDataMap>(
    key: K,
    nextValue: FormDataMap[K],
    ops: WriteOp[],
    options?: { skipRichTextSync?: boolean },
  ) => void
  updateOrder: (newOrder: ORDERType[]) => void
  updateAppearanceConfig: (appearance: ResumeAppearancePatch) => void
  resetToDefaults: () => void
}

export interface ResumeState extends FormSlice, SyncSlice, DocumentSlice {}

const useResumeStore = create<ResumeState>()((set, get) => ({
  // --- Form state defaults ---
  ...RESUME_FORM_DEFAULTS,
  order: DEFAULT_ORDER,
  activeTabId: 'basics',
  openSections: ['basics'],
  visibility: DEFAULT_VISIBILITY,
  type: 'default',
  templateBinding: undefined,

  // --- Sync slice ---
  ...createSyncSlice(set, get),

  // --- Document slice ---
  ...createDocumentSlice(set, get),

  // --- Form actions ---
  getResumeFormData: () => readFormData(get()),

  getPersistedSnapshot: () => getPersistedSnapshot(get()),

  getHistoryRestoreSource: () => {
    const state = get()

    return {
      snapshot: sanitizeDeep(getPersistedSnapshot(state)),
      updatedAt: state.docHandle?.doc()?._metadata?.updatedAt ?? null,
    }
  },

  updateActiveTabId: (newActiveTab) => set({ activeTabId: newActiveTab }),

  // 单开集合：纯本地 UI 态（不写 Automerge），协作经 UI 广播同步。展开自动置为 activeTab。
  setSectionOpen: (id, open) =>
    set((state) => {
      if (open) {
        if (state.openSections.length === 1 && state.openSections[0] === id)
          return {}

        return { openSections: [id], activeTabId: id }
      }
      if (!state.openSections.includes(id)) return {}

      return { openSections: [] }
    }),

  updateForm: (key, data) => {
    const current = get()[key]
    const patch = sanitizeDeep(data)
    const next = { ...current, ...patch }

    if (!Object.keys(patch).some((field) => isEntryCollection(key, field))) {
      applyResumeChange(set, get, { [key]: next }, (doc) => {
        ensureSection(doc, key)
        applyPatch(doc[key], patch)
      })

      notifyRichTextExternalWrite(get().currentResumeId, key, current, next)

      return
    }

    const plan = planRemoteFormSync(current, next, [], ['photo'], key)

    get().updateFormFields(key, next, buildWriteOps(plan, key, classifyLeaf))
  },

  updateFormFields: (key, nextValue, ops, options) => {
    const previous = get()[key]

    // 乐观本地状态：整段替换该 section 的普通 JS 状态（与 Automerge CRDT 是两套存储）。
    // 文档侧按字段级写操作应用，避免整段覆盖导致的跨字段抢占。
    applyResumeChange(
      set,
      get,
      { [key]: nextValue } as Partial<ResumeState>,
      (doc) => {
        ensureSection(doc, key)

        // 初次编辑旧空栏时，条目只存在于规范化后的默认值中。
        const section = doc[key] as Record<string, unknown>

        for (const op of ops) {
          const field = String(op.path[1])

          if (section[field] === undefined && isEntryCollection(key, field)) {
            section[field] = sanitizeDeep(
              (RESUME_FORM_DEFAULTS[key] as Record<string, unknown>)[field],
            )
          }
        }

        get().docManager?.applyWriteOps(doc, ops)
      },
    )

    if (!options?.skipRichTextSync) {
      notifyRichTextExternalWrite(
        get().currentResumeId,
        key,
        previous,
        nextValue,
      )
    }
  },

  updateOrder: (newOrder) => {
    applyResumeChange(set, get, { order: newOrder }, (doc) => {
      doc.order = [...newOrder]
    })
  },

  updateAppearanceConfig: (appearance) => {
    const sanitized = sanitizeDeep(appearance)

    if (Object.keys(sanitized).length === 0) {
      return
    }

    applyResumeChange(set, get, { appearanceDirty: true }, (doc) => {
      if (sanitized.spacing) {
        doc.spacing = { ...(doc.spacing ?? {}), ...sanitized.spacing }
      }
      if (sanitized.font) {
        doc.font = { ...(doc.font ?? {}), ...sanitized.font }
      }
      if (sanitized.theme) {
        doc.theme = { ...(doc.theme ?? {}), ...sanitized.theme }
      }
    })
  },

  changeType: (type) => {
    applyResumeChange(set, get, { type }, (doc) => {
      doc.type = type
    })
  },

  setTemplateBinding: (templateBinding) => {
    const previousBinding = get().templateBinding

    applyResumeChange(
      set,
      get,
      { templateBinding },
      (doc) => {
        doc.templateBinding = templateBinding
      },
      (error) => {
        set({ templateBinding: previousBinding })

        throw error
      },
    )
  },

  toggleVisibility: (id) => {
    const nextValue = !get().visibility[id]

    applyResumeChange(
      set,
      get,
      (prev) => ({ visibility: { ...prev.visibility, [id]: nextValue } }),
      (doc) => {
        ensureSection(doc, 'visibility')
        doc.visibility[id] = nextValue
      },
    )
  },

  getVisibility: (id) => get().visibility[id] !== true,

  setVisibility: (id, isHidden) => {
    applyResumeChange(
      set,
      get,
      (prev) => ({ visibility: { ...prev.visibility, [id]: isHidden } }),
      (doc) => {
        ensureSection(doc, 'visibility')
        doc.visibility[id] = isHidden
      },
    )
  },

  resetToDefaults: () => {
    useResumeConfigStore.getState().resetConfig()

    const defaultState = {
      ...RESUME_FORM_DEFAULTS,
      order: DEFAULT_ORDER,
      visibility: DEFAULT_VISIBILITY,
    }

    if (!get().isInitialized) {
      set({ ...defaultState, templateBinding: undefined })

      return
    }

    const previous = readFormData(get())

    // 已打开的简历沿用当前模板与类型，云端文档和离线保存使用同一份重置结果。
    applyResumeChange(set, get, defaultState, (doc) => {
      Object.assign(doc, getPersistedSnapshot(get()))
    })

    const resumeId = get().currentResumeId

    for (const sectionKey of Object.keys(RESUME_FORM_DEFAULTS) as Array<
      keyof FormDataMap
    >) {
      notifyRichTextExternalWrite(
        resumeId,
        sectionKey,
        previous[sectionKey],
        RESUME_FORM_DEFAULTS[sectionKey],
      )
    }
  },
}))

registerResumeConfigPersistence((appearance) =>
  useResumeStore.getState().updateAppearanceConfig(appearance),
)

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    useResumeStore.getState().cleanup()
  })
}

export default useResumeStore
