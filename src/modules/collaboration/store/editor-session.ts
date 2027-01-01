import { toast } from 'sonner'
import { useMemo } from 'react'
import type { Transaction } from 'yjs'
import { create } from 'zustand'
import type { FormDataMap } from '@/modules/resume/contracts/fields'
import type { CollaborationRole, CollaborationSelf } from '../contracts/session'
import type { CollabExtensionConfig } from '../adapters/richtext/binding/collab-extensions'
import type { StartRichTextSession } from '../contracts/rich-text'
import { buildFragmentKey } from '../adapters/richtext/document/fragment-key'
import { collectHostMirrorUpdates } from '../adapters/richtext/document/mirror'
import { RICH_FIELDS } from '../adapters/richtext/document/rich-fields'
import {
  fragmentToHtml,
  normalizedHtml,
  replaceFragmentFromHtml,
} from '../adapters/richtext/document/seed'
import { RichTextCollabSession } from '../adapters/richtext/document/yjs-doc'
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

const INITIAL_LOAD_ORIGIN = 'initial-load'
const EXTERNAL_SYNC_ORIGIN = 'external-sync'

let activeHostController: ReturnType<typeof createHostController> | undefined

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

function createHostController(
  session: RichTextCollabSession,
  readSeed: StartRichTextSession['readSeed'],
  onHostMirror: StartRichTextSession['onHostMirror'],
) {
  const dirty = new Set<string>()
  let timer: ReturnType<typeof setTimeout> | undefined

  const flushMirror = () => {
    clearTimeout(timer)

    if (!dirty.size || !onHostMirror) return

    const data = readSeed()

    if (!data) return

    try {
      const updates = collectHostMirrorUpdates(session, dirty, data)

      if (updates.length) onHostMirror(updates)

      dirty.clear()
    } catch {
      toast.error('协作内容同步失败，请重新连接')
    }
  }

  const remember = (key: string) => {
    dirty.add(key)
    clearTimeout(timer)
    timer = setTimeout(flushMirror, HOST_MIRROR_DEBOUNCE_MS)
  }

  const onChange = (tr: Transaction) => {
    if (tr.origin === EXTERNAL_SYNC_ORIGIN || tr.origin === INITIAL_LOAD_ORIGIN)
      return

    for (const key of changedKeys(session, tr)) remember(key)
  }

  session.doc.on('afterTransaction', onChange)

  return {
    remember,
    flushMirror,
    dispose({ skipFlush = false } = {}) {
      session.doc.off('afterTransaction', onChange)
      clearTimeout(timer)

      if (!skipFlush) flushMirror()
    },
  }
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
      const fromPeer = role === 'guest' || (!seed && inbox.peerCount() > 0)
      let synced = false

      if (fromPeer) {
        provider.connect()

        synced = await provider.waitForInitialSync()

        if (get().session !== session) return
        if (!synced && (role === 'guest' || inbox.peerCount()))
          throw new Error('未能同步协作正文，请重新加入')
      }

      if (role === 'host') {
        const data = readSeed()

        if (!data) throw new Error('未取得当前简历，无法初始化协作')

        if (synced) {
          // 在线同伴持有本次会话的正文，直接沿用其片段，避免重复插入。
          const updates = collectHostMirrorUpdates(
            session,
            new Set(session.doc.share.keys()),
            data,
          )

          if (updates.length) onHostMirror?.(updates)
        } else {
          for (const entry of RICH_FIELDS) {
            for (const { relativePath, html, entryId } of entry.list(data)) {
              if (!html.trim()) continue

              const key = buildFragmentKey(
                entry.sectionKey,
                relativePath,
                entryId,
              )

              replaceFragmentFromHtml(
                session.getFieldFragment(key),
                html,
                session.schema,
                INITIAL_LOAD_ORIGIN,
              )
            }
          }

          if (!fromPeer) provider.connect()
        }

        activeHostController = createHostController(
          session,
          readSeed,
          onHostMirror,
        )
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

    activeHostController = undefined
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

    const { schema } = state.session

    for (const { relativePath, html, entryId } of nextItems) {
      const key = buildFragmentKey(sectionKey as string, relativePath, entryId)
      const prevHtml = prevMap.get(key)

      prevMap.delete(key)

      if (
        prevHtml !== undefined &&
        normalizedHtml(prevHtml) === normalizedHtml(html)
      ) {
        continue
      }

      try {
        const fragment = state.session.getFieldFragment(key)

        // 正文比经历结构先到时，结构写入后用现有片段更新表单。
        if (prevHtml === undefined && fragment.length) {
          activeHostController?.remember(key)
          continue
        }

        if (
          normalizedHtml(fragmentToHtml(fragment, schema)) ===
          normalizedHtml(html)
        )
          continue

        replaceFragmentFromHtml(fragment, html, schema, EXTERNAL_SYNC_ORIGIN)
      } catch {
        toast.error('外部编辑同步失败，请重新连接协作')
      }
    }

    for (const key of prevMap.keys()) {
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
