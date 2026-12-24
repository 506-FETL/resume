import { useMemo } from 'react'
import type { CollaborationSelf } from '../contracts/session'
import type { CollabExtensionConfig } from '../adapters/richtext/binding/collab-extensions'
import { create } from 'zustand'
import type { StartRichTextSession } from '../contracts/rich-text'
import { buildEditorExtensions } from '../adapters/richtext/binding/collab-extensions'
import { buildFragmentKey } from '../adapters/richtext/document/fragment-key'
import { RICH_FIELDS } from '../adapters/richtext/document/rich-fields'
import { seedFragmentFromHtml } from '../adapters/richtext/document/seed'
import { SupabaseYjsProvider } from '../adapters/richtext/transport/supabase-yjs-provider'
import { RichTextCollabSession } from '../adapters/richtext/document/yjs-doc'

interface RichTextCollabStore {
  session: RichTextCollabSession | null
  provider: SupabaseYjsProvider | null
  ready: boolean
  start: (params: StartRichTextSession) => void
  stop: () => void
}

// host 在 provider 订阅成功后等待初始同步 settle 再种子化的兜底延时。
const SEED_SETTLE_DELAY = 800

// 待执行的种子化定时器，stop() 时取消，避免向已销毁文档注入。
let seedTimer: ReturnType<typeof setTimeout> | null = null

/** 用编辑器同一套扩展（无 collab 分支）供种子化 generateJSON/getSchema 使用。 */
function seedExtensions() {
  return buildEditorExtensions()
}

const useRichTextCollabStore = create<RichTextCollabStore>()((set, get) => ({
  session: null,
  provider: null,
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
  }) => {
    // 幂等：先清理已有（覆盖 resumeHosting 重连等无前置 stop 的路径）
    get().stop()

    const session = new RichTextCollabSession()

    const provider = new SupabaseYjsProvider(
      resumeId,
      sessionId,
      session.doc,
      session.awareness,
    )

    // 从连接第一帧就带上稳定 id，确保该端广播的所有 awareness 状态（含随后被 start/stop
    // 竞态遗留的幽灵）都归属同一个人，供远端去重。身份后续由 SimpleEditor 直接刷新 awareness。
    session.setLocalUser({ name: userName, color, id: userId })
    provider.connect()

    set({ session, provider, ready: true })

    // host 种子化：等待初始同步 settle 后，对仍为空的 fragment 注入现有 HTML。
    // - 全新分享（seed=true）：直接种子化。
    // - 重连（seed=false，如 resumeHosting）：仅当无远端在场（无人持有内容）才回落种子化，
    //   避免与他人已有 Yjs 状态叠加造成重复；有远端时等其 sync 响应补齐。
    // 两种情况都靠 seedFragmentFromHtml 的原子空检查（fragment 非空即跳过）兜底防覆盖。
    if (role === 'host') {
      seedTimer = setTimeout(() => {
        seedTimer = null

        // 会话可能已被销毁
        if (get().session !== session) {
          return
        }
        // 重连且有远端在场时不种子化（内容将由远端 sync 补齐）
        if (!seed && provider.getRemotePeerCount() > 0) {
          return
        }

        const data = readSeed()

        if (!data) return

        const extensions = seedExtensions()

        for (const entry of RICH_FIELDS) {
          for (const { relativePath, html, entryId } of entry.list(data)) {
            try {
              const key = buildFragmentKey(
                entry.sectionKey as string,
                relativePath,
                entryId,
              )

              const fragment = session.getFieldFragment(key)

              seedFragmentFromHtml(fragment, html, extensions)
            } catch (error) {
              console.warn('[richtext-collab] seed failed:', error)
            }
          }
        }
      }, SEED_SETTLE_DELAY)
    }
  },

  stop: () => {
    if (seedTimer !== null) {
      clearTimeout(seedTimer)
      seedTimer = null
    }

    const { session, provider } = get()

    provider?.destroy()
    session?.destroy()

    if (session || provider) {
      set({ session: null, provider: null, ready: false })
    }
  },
}))

/**
 * 为某个富文本字段生成协作配置（fragment + provider + user），未协作时返回 undefined。
 *
 * 传给 `SimpleEditor` 的 `collab` prop。standalone 时（无协作会话或 Yjs 层未就绪）
 * 返回 undefined，编辑器回落普通 HTML 模式。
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
        // 稳定人类身份：用于按“人”去重编辑器光标，避免重连 / 竞态遗留重复竖线。
        id: self.userId,
      },
    }
  }, [ready, session, provider, key, self])
}

export default useRichTextCollabStore
