import type { JobDescriptionToolSession } from './const'
import { create } from 'zustand'
import { createInitialJobDescriptionToolSession } from './const'

const storageKey = 'optimize-job-description-tool-storage'

export const initialSession = createInitialJobDescriptionToolSession()

interface JobDescriptionStore {
  sessions: Record<string, JobDescriptionToolSession>
  load: (key: string, legacyKey?: string) => void
  update: (
    key: string,
    changes: Partial<JobDescriptionToolSession>,
    persist?: 'stream',
  ) => void
}

function readSession(
  key: string,
  legacyKey?: string,
): JobDescriptionToolSession {
  try {
    const stored = localStorage.getItem(`${storageKey}:${key}`)

    const raw = stored
      ? JSON.parse(stored)
      : legacyKey
        ? JSON.parse(localStorage.getItem(storageKey) ?? 'null')?.state
            ?.sessions?.[legacyKey]
        : null

    if (!raw || typeof raw !== 'object') return initialSession

    return {
      ...initialSession,
      ...raw,
      analyzing: false,
      analysisOpen: !raw.analyzing && Boolean(raw.analysisOpen),
      analysisError: raw.analyzing
        ? '上次比对已中断，请重试。'
        : (raw.analysisError ?? null),
      analysisState: {
        ...initialSession.analysisState,
        ...raw.analysisState,
        logs: raw.analysisState?.logs ?? {},
      },
    }
  } catch {
    return initialSession
  }
}

const useJobDescriptionToolStore = create<JobDescriptionStore>()(
  (set, get) => ({
    sessions: {},
    load: (key, legacyKey) => {
      const existing = get().sessions[key]

      if (existing && (existing !== initialSession || !legacyKey)) return

      const session = readSession(key, legacyKey)

      set((state) => ({ sessions: { ...state.sessions, [key]: session } }))
    },
    update: (key, changes, mode) => {
      const sessions = get().sessions
      const session = { ...(sessions[key] ?? initialSession), ...changes }

      set({ sessions: { ...sessions, [key]: session } })

      if (mode === 'stream') return

      try {
        localStorage.setItem(storageKey + ':' + key, JSON.stringify(session))
      } catch {
        // 浏览器空间耗尽时，当前标签页仍可编辑。
      }
    },
  }),
)

export default useJobDescriptionToolStore
