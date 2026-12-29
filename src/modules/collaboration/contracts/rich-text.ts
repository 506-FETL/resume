import type { FormDataMap } from '@/modules/resume/contracts/fields'
import type { CollaborationRole } from './session'

export interface RichFieldMirrorUpdate {
  sectionKey: keyof FormDataMap
  relativePath: string
  entryId?: string
  html: string
}

export interface RichTextInbox {
  send(packet: Record<string, unknown>): void
  listen(handlers: {
    packet: (sender: string, packet: unknown) => void
    leave: (sender: string) => void
    ready: () => void
  }): () => void
  peerCount(): number
  topic(): string
}

export interface StartRichTextSession {
  inbox?: RichTextInbox
  resumeId: string
  sessionId: string
  role: CollaborationRole
  userName: string
  color: string
  /** 稳定的人类身份（登录 userId）。写入 awareness，供远端按“人”去重光标。 */
  userId?: string
  /** 仅全新 host 分享为 true；加入/重连为 false，避免重复种子化 */
  readSeed: () => FormDataMap | undefined
  seed: boolean
  /** 房主文档级单写者回调：把变更的 Yjs fragment HTML 统一写回表单与 Automerge。 */
  onHostMirror?: (updates: RichFieldMirrorUpdate[]) => void
}

export interface RichTextSessionStore {
  getState(): {
    start(params: StartRichTextSession): Promise<void> | void
    stop(options?: { skipFlush?: boolean }): void
    flushMirror?(): void
    syncExternalSection<K extends keyof FormDataMap>(
      resumeId: string,
      sectionKey: K,
      prevSection: FormDataMap[K],
      nextSection: FormDataMap[K],
    ): void
  }
}
