import { toast } from 'sonner'
import { useMemo } from 'react'
import type { Transaction } from 'yjs'
import { applyUpdate, encodeStateAsUpdate } from 'yjs'
import { create } from 'zustand'
import type { FormDataMap } from '@/modules/resume/contracts/fields'
import type { CollaborationRole, CollaborationSelf } from '../contracts/session'
import type { CollabExtensionConfig } from '../adapters/richtext/binding/collab-extensions'
import type {
  RichFieldMirrorUpdate,
  StartRichTextSession,
} from '../contracts/rich-text'
import { buildEditorExtensions } from '../adapters/richtext/binding/collab-extensions'
import { buildFragmentKey } from '../adapters/richtext/document/fragment-key'
import { collectHostMirrorUpdates } from '../adapters/richtext/document/mirror'
import { RICH_FIELDS } from '../adapters/richtext/document/rich-fields'
import {
  computeRichFieldHashes,
  fragmentToHtml,
  hashRichHtml,
  replaceFragmentFromHtml,
} from '../adapters/richtext/document/seed'
import { RichTextCollabSession } from '../adapters/richtext/document/yjs-doc'
import {
  COMPACT_AT,
  loadPersistedYjsState,
  savePersistedYjsState,
} from '../adapters/richtext/persistence'
import { SupabaseYjsProvider } from '../adapters/richtext/transport/supabase-yjs-provider'

interface RichTextCollabStore {
  session: RichTextCollabSession | null
  provider: SupabaseYjsProvider | null
  resumeId: string | null
  role: CollaborationRole | null
  ready: boolean
  start: (params: StartRichTextSession) => Promise<void>
  stop: (options?: { skipFlush?: boolean }) => void
  flushMirror: () => void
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
  schedulePersist: () => void
  flushMirror: () => void
  dispose: (options?: { skipFlush?: boolean }) => void
}

let activeHostController: ActiveHostController | null = null

function createHostController(params: {
  resumeId: string
  session: RichTextCollabSession
  revision: string
  readSeed: () => FormDataMap | undefined
  onHostMirror?: (updates: RichFieldMirrorUpdate[]) => void
}): ActiveHostController {
  const { resumeId, session, readSeed, onHostMirror } = params
  const dirtyMirrorKeys = new Set<string>()
  let mirrorTimer: ReturnType<typeof setTimeout> | null = null
  let persistTimer: ReturnType<typeof setTimeout> | null = null
  let persistDirty = false
  let revision = params.revision
  let writing: Promise<void> | null = null
  let discard = false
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
        buildEditorExtensions(),
      )

      if (updates.length > 0) {
        onHostMirror(updates)
      }
    } catch {
      for (const key of keys) dirtyMirrorKeys.add(key)
      toast.error('协作内容同步失败，请重新连接')
    }
  }

  const flushPersist = (closing = false) => {
    clearPersistTimer()

    if (disposed || !persistDirty || discard) return

    flushMirror()

    const currentData = readSeed()

    if (!currentData || dirtyMirrorKeys.size) return

    const state = encodeStateAsUpdate(session.doc)
    const fieldHashes = computeRichFieldHashes(currentData)

    persistDirty = false

    const write = async () => {
      if (discard) return

      try {
        revision = await savePersistedYjsState(
          resumeId,
          state,
          fieldHashes,
          revision,
          closing,
        )
      } catch (error) {
        if (!disposed) persistDirty = true
        if (!discard)
          toast.error(
            error instanceof Error && error.message.startsWith('协作快照')
              ? error.message
              : '协作快照保存失败，请检查网络并重试',
          )
      }
    }

    // 同一房主的快照依次使用上次确认的修订号，多标签页仍由数据库裁决。
    const next = writing ? writing.then(write) : write()

    writing = next

    next.then(() => {
      if (writing === next) writing = null
    })
  }

  const scheduleMirror = () => {
    clearMirrorTimer()
    mirrorTimer = setTimeout(flushMirror, HOST_MIRROR_DEBOUNCE_MS)
  }

  const schedulePersist = () => {
    persistDirty = true
    clearPersistTimer()
    persistTimer = setTimeout(() => flushPersist(), HOST_PERSIST_DEBOUNCE_MS)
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
    flushPersist(true)
  }

  const onHide = () => {
    if (document.visibilityState === 'hidden') onPageHide()
  }

  session.doc.on('afterTransaction', onAfterTransaction)
  window.addEventListener('pagehide', onPageHide)
  window.addEventListener('beforeunload', onPageHide)
  document.addEventListener('visibilitychange', onHide)

  return {
    flushMirror,
    schedulePersist,
    dispose: ({ skipFlush = false } = {}) => {
      discard = skipFlush

      if (!skipFlush) {
        flushMirror()
        flushPersist()
      }

      disposed = true
      clearMirrorTimer()
      clearPersistTimer()
      session.doc.off('afterTransaction', onAfterTransaction)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('beforeunload', onPageHide)
      document.removeEventListener('visibilitychange', onHide)
    },
  }
}

function reconcile(
  session: RichTextCollabSession,
  data: FormDataMap,
  hashes: Record<string, string>,
) {
  const extensions = buildEditorExtensions()
  const fields = computeRichFieldHashes(data)
  let changed = false

  for (const entry of RICH_FIELDS) {
    for (const { relativePath, html, entryId } of entry.list(data)) {
      const key = buildFragmentKey(entry.sectionKey, relativePath, entryId)

      if (fields[key] === hashes[key]) continue

      replaceFragmentFromHtml(
        session.getFieldFragment(key),
        html,
        extensions,
        INITIAL_LOAD_ORIGIN,
      )

      changed = true
    }
  }

  for (const key of session.doc.share.keys()) {
    if (Object.hasOwn(fields, key)) continue

    const fragment = session.getFieldFragment(key)

    if (fragment.length) {
      session.doc.transact(
        () => fragment.delete(0, fragment.length),
        INITIAL_LOAD_ORIGIN,
      )

      changed = true
    }
  }

  return changed
}

const useRichTextCollabStore = create<RichTextCollabStore>()((set, get) => ({
  session: null,
  provider: null,
  resumeId: null,
  role: null,
  ready: false,

  flushMirror: () => activeHostController?.flushMirror(),
  start: async ({
    inbox,
    resumeId,
    role,
    userName,
    color,
    userId,
    seed,
    readSeed,
    onHostMirror,
  }) => {
    get().stop()

    if (!inbox) throw new Error('协作收件箱未授权，请重新连接')

    const session = new RichTextCollabSession()

    const provider = new SupabaseYjsProvider(
      inbox,
      session.doc,
      session.awareness,
    )

    session.setLocalUser({ name: userName, color, id: userId })
    set({ session, provider, resumeId, role, ready: false })

    try {
      if (role === 'guest') {
        provider.connect()
        await provider.waitForInitialSync(3000, 1500, true)

        if (get().session !== session) return
        if (!provider.hasHandshake())
          throw new Error('未能同步协作正文，请重新加入')
      } else {
        const persisted = await loadPersistedYjsState(resumeId)

        if (get().session !== session) return

        // 仅在新会话切断旧的文档血统；重连必须保留同伴仍引用的结构 ID。
        const compact = seed && (persisted.state?.length ?? 0) >= COMPACT_AT

        if (persisted.state && !compact)
          applyUpdate(session.doc, persisted.state, INITIAL_LOAD_ORIGIN)

        let revision = persisted.revision

        if (!seed) {
          provider.connect()
          await provider.waitForInitialSync()

          if (get().session !== session) return
          if (
            !provider.hasHandshake() &&
            (!provider.isConnected() || provider.getRemotePeerCount() > 0)
          )
            throw new Error('协作连接尚未同步，请重试')
        }

        const data = readSeed()

        if (!data) throw new Error('未取得当前简历，无法初始化协作')
        if (seed || !provider.hasReceivedRemoteSync()) {
          const changed = reconcile(
            session,
            data,
            compact ? {} : persisted.fieldHashes,
          )

          if (changed || !persisted.state || compact) {
            revision = await savePersistedYjsState(
              resumeId,
              encodeStateAsUpdate(session.doc),
              computeRichFieldHashes(data),
              revision,
            )

            if (get().session !== session) return
          }
        }

        activeHostController = createHostController({
          resumeId,
          session,
          readSeed,
          onHostMirror,
          revision,
        })

        if (seed) provider.connect()
        else if (provider.hasReceivedRemoteSync() && onHostMirror) {
          const updates = collectHostMirrorUpdates(
            session,
            new Set(session.doc.share.keys()),
            data,
            buildEditorExtensions(),
          )

          if (updates.length) onHostMirror(updates)

          activeHostController.schedulePersist()
        }
      }

      set({ ready: true })
    } catch (error) {
      if (get().session !== session) return

      get().stop({ skipFlush: true })

      throw error
    }
  },

  stop: (options) => {
    const controller = activeHostController

    activeHostController = null
    controller?.dispose(options)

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

    if (!state.ready || !state.session || state.resumeId !== resumeId) {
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

    let extensions: ReturnType<typeof buildEditorExtensions> | null = null

    for (const { relativePath, html, entryId } of nextItems) {
      const key = buildFragmentKey(sectionKey as string, relativePath, entryId)
      const prevHtml = prevMap.get(key)

      prevMap.delete(key)

      if (
        prevHtml !== undefined &&
        hashRichHtml(prevHtml) === hashRichHtml(html)
      ) {
        continue
      }

      // 新追加的空经历条目不需要替换空 fragment
      if (prevHtml === undefined && html.trim() === '') {
        continue
      }

      if (!extensions) {
        extensions = buildEditorExtensions()
      }

      try {
        const fragment = state.session.getFieldFragment(key)

        if (
          hashRichHtml(fragmentToHtml(fragment, extensions)) ===
          hashRichHtml(html)
        )
          continue

        replaceFragmentFromHtml(
          fragment,
          html,
          extensions,
          EXTERNAL_SYNC_ORIGIN,
        )
      } catch {
        toast.error('外部编辑同步失败，请重新连接协作')
      }
    }

    for (const key of prevMap.keys()) {
      const fragment = state.session.getFieldFragment(key)

      if (fragment.length)
        state.session.doc.transact(
          () => fragment.delete(0, fragment.length),
          EXTERNAL_SYNC_ORIGIN,
        )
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
