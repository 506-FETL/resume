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
  YjsSnapshotConflict,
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
const HOST_STRUCTURE_WAIT_MS = 5000

const INITIAL_LOAD_ORIGIN = 'initial-load'
const EXTERNAL_SYNC_ORIGIN = 'external-sync'

interface ActiveHostController {
  attachEntry: (key: string) => boolean
  removeEntry: (key: string) => void
  flushMirror: () => void
  dispose: (options?: { skipFlush?: boolean }) => void
}

let activeHostController: ActiveHostController | null = null

function changedKeys(session: RichTextCollabSession, tr: Transaction) {
  const keys: string[] = []

  for (const [key, type] of session.doc.share) {
    if (tr.changed.has(type) || tr.changedParentTypes.has(type)) keys.push(key)
  }

  return keys
}

function clearFragment(
  session: RichTextCollabSession,
  key: string,
  origin: string,
) {
  const fragment = session.getFieldFragment(key)

  if (!fragment.length) return

  session.doc.transact(() => fragment.delete(0, fragment.length), origin)
}

function createHostController(params: {
  resumeId: string
  session: RichTextCollabSession
  revision: string
  remoteKeys: ReadonlySet<string>
  removedKeys: Set<string>
  readSeed: () => FormDataMap | undefined
  onHostMirror?: (updates: RichFieldMirrorUpdate[]) => void
}): ActiveHostController {
  const { resumeId, session, readSeed, onHostMirror, removedKeys } = params
  let dirtyMirrorKeys = new Set<string>()
  const waitingForStructure = new Map<string, number>()
  let mirrorTimer: ReturnType<typeof setTimeout> | null = null
  let persistTimer: ReturnType<typeof setTimeout> | null = null
  let persistDirty = false
  let revision = params.revision
  let writing: Promise<void> | null = null
  let conflicted = false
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

    if (disposed || !dirtyMirrorKeys.size || !onHostMirror) return

    const currentData = readSeed()

    if (!currentData) return

    const pending = dirtyMirrorKeys

    try {
      const { updates, unmatched } = collectHostMirrorUpdates(
        session,
        pending,
        currentData,
        buildEditorExtensions(),
      )

      dirtyMirrorKeys = new Set()

      // 正文留在 Y.Doc，条目结构到达时再唤醒对应的键，其他字段无需反复扫描它。
      for (const key of pending) {
        if (!unmatched.has(key)) waitingForStructure.delete(key)
        else if (!waitingForStructure.has(key))
          waitingForStructure.set(key, Date.now() + HOST_STRUCTURE_WAIT_MS)
      }

      if (updates.length > 0) onHostMirror(updates)
    } catch {
      for (const key of pending) {
        if (!removedKeys.has(key)) dirtyMirrorKeys.add(key)
      }

      toast.error('协作内容同步失败，请重新连接')

      return false
    }
  }

  const flushPersist = (closing = false) => {
    clearPersistTimer()

    if (disposed || !persistDirty || discard || conflicted) return

    if (flushMirror() === false) return

    const currentData = readSeed()

    if (!currentData) return

    // 新经历可能已被访客删掉。只限制快照等待时间，结构迟到时仍能补写镜像。
    const remaining = Math.max(0, ...waitingForStructure.values()) - Date.now()

    if (!closing && remaining > 0) {
      persistTimer = setTimeout(() => flushPersist(), remaining)

      return
    }

    const state = encodeStateAsUpdate(session.doc)
    const fieldHashes = computeRichFieldHashes(currentData)

    persistDirty = false

    const write = async () => {
      if (discard || conflicted) return

      try {
        revision = await savePersistedYjsState(
          resumeId,
          state,
          fieldHashes,
          revision,
          closing,
          () => !discard && !conflicted,
        )
      } catch (error) {
        if (error instanceof YjsSnapshotConflict) conflicted = true
        if (!disposed && !conflicted) persistDirty = true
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
    if (conflicted || disposed) return

    persistDirty = true
    clearPersistTimer()
    persistTimer = setTimeout(() => flushPersist(), HOST_PERSIST_DEBOUNCE_MS)
  }

  const rememberChanges = (keys: Iterable<string>) => {
    for (const key of keys) {
      if (removedKeys.has(key))
        clearFragment(session, key, EXTERNAL_SYNC_ORIGIN)
      else dirtyMirrorKeys.add(key)
    }
  }

  const onAfterTransaction = (tr: Transaction) => {
    if (disposed || tr.origin === INITIAL_LOAD_ORIGIN) {
      return
    }

    const touchedKeys = changedKeys(session, tr)

    if (touchedKeys.length === 0) {
      return
    }

    if (tr.origin !== EXTERNAL_SYNC_ORIGIN) {
      rememberChanges(touchedKeys)

      if (onHostMirror) scheduleMirror()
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

  if (params.remoteKeys.size) {
    rememberChanges(params.remoteKeys)
    flushMirror()
    schedulePersist()
  }

  return {
    flushMirror,
    attachEntry(key) {
      removedKeys.delete(key)

      if (waitingForStructure.delete(key)) dirtyMirrorKeys.add(key)
      if (!dirtyMirrorKeys.has(key)) return false

      // Automerge 可能仍在分派 change 事件，等当前结构提交完成再写回。
      queueMicrotask(flushMirror)
      schedulePersist()

      return true
    },
    removeEntry(key) {
      removedKeys.add(key)
      waitingForStructure.delete(key)
      dirtyMirrorKeys.delete(key)
    },
    dispose: ({ skipFlush = false } = {}) => {
      discard = skipFlush

      if (!skipFlush) {
        flushMirror()
        flushPersist(true)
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
  origin: string,
  remoteKeys: Set<string>,
) {
  const extensions = buildEditorExtensions()
  const fields = computeRichFieldHashes(data)

  // 基线中有而当前结构没有的是已删条目，只有新出现的键才需要等待结构。
  const removedKeys = new Set(
    Object.keys(hashes).filter((key) => !Object.hasOwn(fields, key)),
  )

  let changed = removedKeys.size > 0

  for (const key of removedKeys) remoteKeys.delete(key)

  for (const entry of RICH_FIELDS) {
    for (const { relativePath, html, entryId } of entry.list(data)) {
      const key = buildFragmentKey(entry.sectionKey, relativePath, entryId)

      if (remoteKeys.has(key) || fields[key] === hashes[key]) continue

      replaceFragmentFromHtml(
        session.getFieldFragment(key),
        html,
        extensions,
        origin,
      )

      changed = true
    }
  }

  for (const key of session.doc.share.keys()) {
    if (Object.hasOwn(fields, key) || remoteKeys.has(key)) continue
    if (session.getFieldFragment(key).length) {
      clearFragment(session, key, origin)
      changed = true
    }
  }

  return { changed, removedKeys }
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
      () => get().ready,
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
        const current = () => get().session === session
        const persisted = await loadPersistedYjsState(resumeId, current)

        if (get().session !== session) return

        // 仅在新会话切断旧的文档血统；重连必须保留同伴仍引用的结构 ID。
        const compact = seed && (persisted.state?.length ?? 0) >= COMPACT_AT

        if (persisted.state && !compact)
          applyUpdate(session.doc, persisted.state, INITIAL_LOAD_ORIGIN)

        let revision = persisted.revision
        const remoteKeys = new Set<string>()

        const rememberRemote = (tr: Transaction) => {
          if (tr.origin === provider) {
            for (const key of changedKeys(session, tr)) remoteKeys.add(key)
          }
        }

        if (!seed) {
          session.doc.on('afterTransaction', rememberRemote)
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

        // 访客的增量只代表实际变更的字段。其余字段仍需把断线期间的修改广播出去。
        const { changed, removedKeys } = reconcile(
          session,
          data,
          compact ? {} : persisted.fieldHashes,
          seed ? INITIAL_LOAD_ORIGIN : EXTERNAL_SYNC_ORIGIN,
          remoteKeys,
        )

        // 远端正文先到时，等结构和镜像齐备后由房主队列携带原修订号首次落库。
        if (!remoteKeys.size && (changed || !persisted.state || compact)) {
          revision = await savePersistedYjsState(
            resumeId,
            encodeStateAsUpdate(session.doc),
            computeRichFieldHashes(data),
            revision,
            false,
            current,
          )

          if (get().session !== session) return
        }

        session.doc.off('afterTransaction', rememberRemote)

        activeHostController = createHostController({
          resumeId,
          session,
          readSeed,
          onHostMirror,
          revision,
          remoteKeys,
          removedKeys,
        })

        if (seed) provider.connect()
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

      if (prevHtml === undefined && activeHostController?.attachEntry(key))
        continue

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
      activeHostController?.removeEntry(key)
      clearFragment(state.session, key, EXTERNAL_SYNC_ORIGIN)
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
