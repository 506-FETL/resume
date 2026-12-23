import type { FormDataMap } from '@/modules/resume/contracts/fields'
import type { CollaborationRole } from './session'

export interface StartRichTextSession {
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
}

export interface RichTextSessionStore {
  getState(): {
    start(params: StartRichTextSession): void
    stop(): void
  }
}
