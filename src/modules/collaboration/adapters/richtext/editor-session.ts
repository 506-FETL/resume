import { useMemo } from 'react'
import type { Transaction } from 'yjs'
import { applyUpdate, encodeStateAsUpdate } from 'yjs'
import { create } from 'zustand'
import type { FormDataMap } from '@/modules/resume/contracts/fields'
import type {
  CollaborationRole,
  CollaborationSelf,
} from '../../contracts/session'
import type { CollabExtensionConfig } from './binding/collab-extensions'
import type {
  RichFieldMirrorUpdate,
  StartRichTextSession,
} from '../../contracts/rich-text'
import { buildEditorExtensions } from './binding/collab-extensions'
import { buildFragmentKey } from './document/fragment-key'
import { collectHostMirrorUpdates } from './document/mirror'
import { RICH_FIELDS } from './document/rich-fields'
import {
  computeRichFieldHashes,
  hashRichHtml,
  replaceFragmentFromHtml,
  seedFragmentFromHtml,
} from './document/seed'
import { RichTextCollabSession } from './document/yjs-doc'
import { loadPersistedYjsState, savePersistedYjsState } from './persistence'
import { SupabaseYjsProvider } from './transport/supabase-yjs-provider'

interface RichTextCollabStore {
  session: RichTextCollabSession | null
  provider: SupabaseYjsProvider | null
  resumeId: string | null
  role: CollaborationRole | null
  ready: boolean
  start: (params: StartRichTextSession) => void
  stop: () => void
  syncExternalSection: <K extends keyof FormDataMap>(
    resumeId: string,
    sectionKey: K,
    prevSection: FormDataMap[K],
    nextSection: FormDataMap[K],
  ) => void
}

const HOST_MIRROR_DEBOUNCE_MS = 300
const HOST_PERSIST_DEBOUNCE_MS = 1500

const INITIAL_LOAD_ORIGIN = 'initial-load'
const EXTERNAL_SYNC_ORIGIN = 'external-sync'

interface ActiveHostController {
  flushMirror: () => void
  flushPersist: () => void
  dispose: () => void
  schedulePersist: () => void
}

let activeHostController: ActiveHostController | null = null

function seedExtensions() {
  return buildEditorExtensions()
}

function createHostController(params: {
  resumeId: string
  session: RichTextCollabSession
  readSeed: () => FormDataMap | undefined
  onHostMirror?: (updates: RichFieldMirrorUpdate[]) => void
}): ActiveHostController {
  const { resumeId, session, readSeed, onHostMirror } = params
  const dirtyMirrorKeys = new Set<string>()
  let mirrorTimer: ReturnType<typeof setTimeout> | null = null
  let persistTimer: ReturnType<typeof setTimeout> | null = null
  let persistDirty = false
  let disposed = false

  const clearMirrorTimer = () => {
    if (mirrorTimer !== null) {
      clearTimeout(mirrorTimer)
      mirrorTimer = null
    }
  }

  const clearPersistTimer = () => {
    if (persistTimer !== null) {
      clearTimeout(persistTimer)
      persistTimer = null
    }
  }

  const flushMirror = () => {
    clearMirrorTimer()

    if (disposed || dirtyMirrorKeys.size === 0 || !onHostMirror) {
      dirtyMirrorKeys.clear()

      return
    }

    const keys = new Set(dirtyMirrorKeys)

    dirtyMirrorKeys.clear()

    const currentData = readSeed()

    if (!currentData) {
      return
    }

    try {
      const updates = collectHostMirrorUpdates(
        session,
        keys,
        currentData,
        seedExtensions(),
      )

      if (updates.length > 0) {
        onHostMirror(updates)
      }
    } catch (error) {
      console.warn('[richtext-collab] host mirror failed:', error)
    }
  }

  const flushPersist = () => {
    clearPersistTimer()

    if (disposed || !persistDirty) {
      return
    }

    persistDirty = false

    const currentData = readSeed()
    const fieldHashes = currentData ? computeRichFieldHashes(currentData) : {}
    const state = encodeStateAsUpdate(session.doc)

    savePersistedYjsState(resumeId, state, fieldHashes).catch(() => undefined)
  }

  const scheduleMirror = () => {
    clearMirrorTimer()
    mirrorTimer = setTimeout(flushMirror, HOST_MIRROR_DEBOUNCE_MS)
  }

  const schedulePersist = () => {
    persistDirty = true
    clearPersistTimer()
    persistTimer = setTimeout(flushPersist, HOST_PERSIST_DEBOUNCE_MS)
  }

  const onAfterTransaction = (tr: Transaction) => {
    if (disposed || tr.origin === INITIAL_LOAD_ORIGIN) {
      return
    }

    const touchedKeys: string[] = []

    for (const [key, abstractType] of session.doc.share.entries()) {
      if (
        tr.changed.has(abstractType) ||
        tr.changedParentTypes.has(abstractType)
      ) {
        touchedKeys.push(key)
      }
    }

    if (touchedKeys.length === 0) {
      return
    }

    if (tr.origin !== EXTERNAL_SYNC_ORIGIN) {
      for (const key of touchedKeys) {
        dirtyMirrorKeys.add(key)
      }

      if (onHostMirror) {
        scheduleMirror()
      }
    }

    schedulePersist()
  }

  const onPageHide = () => {
    flushMirror()
    flushPersist()
  }

  session.doc.on('afterTransaction', onAfterTransaction)

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', onPageHide)
  }

  return {
    flushMirror,
    flushPersist,
    schedulePersist,
    dispose: () => {
      flushMirror()
      flushPersist()
      disposed = true
      clearMirrorTimer()
      clearPersistTimer()
      session.doc.off('afterTransaction', onAfterTransaction)

      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', onPageHide)
      }
    },
  }
}

const useRichTextCollabStore = create<RichTextCollabStore>()((set, get) => ({
  session: null,
  provider: null,
  resumeId: null,
  role: null,
  ready: false,

  start: ({
    resumeId,
    sessionId,
    role,
    userName,
    color,
    userId,
    seed,
    readSeed,
    onHostMirror,
  }) => {
    get().stop()

    const session = new RichTextCollabSession()

    const provider = new SupabaseYjsProvider(
      resumeId,
      sessionId,
      session.doc,
      session.awareness,
    )

    session.setLocalUser({ name: userName, color, id: userId })
    set({ session, provider, resumeId, role, ready: true })

    if (role !== 'host') {
      provider.connect()

      return
    }

    const hostController = createHostController({
      resumeId,
      session,
      readSeed,
      onHostMirror,
    })

    activeHostController = hostController

    const initializeHost = async () => {
      const persisted = await loadPersistedYjsState(resumeId).catch(() => null)

      if (get().session !== session) {
        return
      }

      if (persisted) {
        try {
          applyUpdate(session.doc, persisted.state, INITIAL_LOAD_ORIGIN)
        } catch (error) {
          console.warn('[richtext-collab] apply persisted state failed:', error)
        }
      }

      if (seed) {
        const data = readSeed()
        let reconciled = false

        if (data) {
          const extensions = seedExtensions()

          for (const entry of RICH_FIELDS) {
            for (const { relativePath, html, entryId } of entry.list(data)) {
              try {
                const key = buildFragmentKey(
                  entry.sectionKey as string,
                  relativePath,
                  entryId,
                )

                const currentHash = hashRichHtml(html)

                if (!persisted || persisted.fieldHashes[key] !== currentHash) {
                  replaceFragmentFromHtml(
                    session.getFieldFragment(key),
                    html,
                    extensions,
                    INITIAL_LOAD_ORIGIN,
                  )

                  reconciled = true
                }
              } catch (error) {
                console.warn('[richtext-collab] seed failed:', error)
              }
            }
          }
        }

        if (get().session !== session) {
          return
        }

        provider.connect()

        if (data && (!persisted || reconciled)) {
          savePersistedYjsState(
            resumeId,
            encodeStateAsUpdate(session.doc),
            computeRichFieldHashes(data),
          ).catch(() => undefined)
        }

        return
      }

      // 房主重连：先以持久化 Yjs 血统接入频道，借两步同步与在场协作者双向补齐，不再盲等 800ms 重复填充
      provider.connect()
      await provider.waitForInitialSync()

      if (get().session !== session) {
        return
      }

      if (
        !persisted &&
        !provider.hasReceivedRemoteSync() &&
        provider.getRemotePeerCount() === 0
      ) {
        const data = readSeed()

        if (!data) {
          return
        }

        const extensions = seedExtensions()
        let seededAny = false

        for (const entry of RICH_FIELDS) {
          for (const { relativePath, html, entryId } of entry.list(data)) {
            try {
              const key = buildFragmentKey(
                entry.sectionKey as string,
                relativePath,
                entryId,
              )

              if (
                seedFragmentFromHtml(
                  session.getFieldFragment(key),
                  html,
                  extensions,
                  INITIAL_LOAD_ORIGIN,
                )
              ) {
                seededAny = true
              }
            } catch (error) {
              console.warn('[richtext-collab] fallback seed failed:', error)
            }
          }
        }

        if (seededAny) {
          savePersistedYjsState(
            resumeId,
            encodeStateAsUpdate(session.doc),
            computeRichFieldHashes(data),
          ).catch(() => undefined)
        }
      }
    }

    initializeHost().catch(() => undefined)
  },

  stop: () => {
    const controller = activeHostController

    activeHostController = null
    controller?.dispose()

    const { session, provider } = get()

    provider?.destroy()
    session?.destroy()

    if (session || provider) {
      set({
        session: null,
        provider: null,
        resumeId: null,
        role: null,
        ready: false,
      })
    }
  },

  syncExternalSection: (resumeId, sectionKey, prevSection, nextSection) => {
    const state = get()

    if (!state.session || state.resumeId !== resumeId) {
      return
    }

    const entry = RICH_FIELDS.find((item) => item.sectionKey === sectionKey)

    if (!entry) {
      return
    }

    const prevMap = new Map<string, string>()

    for (const { relativePath, html, entryId } of entry.list({
      [sectionKey]: prevSection,
    } as unknown as FormDataMap)) {
      prevMap.set(
        buildFragmentKey(sectionKey as string, relativePath, entryId),
        html,
      )
    }

    const nextItems = entry.list({
      [sectionKey]: nextSection,
    } as unknown as FormDataMap)

    let extensions: ReturnType<typeof seedExtensions> | null = null

    for (const { relativePath, html, entryId } of nextItems) {
      const key = buildFragmentKey(sectionKey as string, relativePath, entryId)
      const prevHtml = prevMap.get(key)

      if (prevHtml === html) {
        continue
      }

      // 新追加的空经历条目不需要替换空 fragment
      if (prevHtml === undefined && html.trim() === '') {
        continue
      }

      if (!extensions) {
        extensions = seedExtensions()
      }

      try {
        replaceFragmentFromHtml(
          state.session.getFieldFragment(key),
          html,
          extensions,
          EXTERNAL_SYNC_ORIGIN,
        )
      } catch (error) {
        console.warn('[richtext-collab] external sync failed:', error)
      }
    }
  },
}))

/**
 * 为某个富文本字段生成协作配置（fragment + provider + user），未协作时返回 undefined。
 */
export function useRichTextCollab(
  sectionKey: string,
  relativePath: string,
  self: CollaborationSelf | null,
  entryId?: string,
): CollabExtensionConfig | undefined {
  const session = useRichTextCollabStore((state) => state.session)
  const provider = useRichTextCollabStore((state) => state.provider)
  const ready = useRichTextCollabStore((state) => state.ready)

  const key = buildFragmentKey(sectionKey, relativePath, entryId)

  return useMemo(() => {
    if (!ready || !session || !provider || !self) {
      return undefined
    }

    return {
      fragment: session.getFieldFragment(key),
      provider,
      user: {
        name: self.userName,
        color: self.color,
        id: self.userId,
      },
    }
  }, [ready, session, provider, key, self])
}

export default useRichTextCollabStore
