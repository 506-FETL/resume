import type { ResolvedShareVersionSource, SharePurpose } from './share.types'

export interface CreationSettings {
  label: string | null
  expiresAt: string | null
  purpose: SharePurpose
  showPhone: boolean
  showEmail: boolean
  allowComments: boolean
  activate: boolean
}

export interface PublicationScope {
  ownerId: string
  generation: number
  assertCurrent(ownerId?: string): void
}

export type FrozenVersion = Extract<
  ResolvedShareVersionSource,
  { kind: 'history' }
>

export type CreationPhase =
  | 'frozen'
  | 'insert-unknown'
  | 'activation-unknown'
  | 'cleanup-unknown'
  | 'read-unknown'
  | 'existing'
  | 'removed'
  | 'changed'

const instructions: Record<CreationPhase, string> = {
  frozen: '链接未创建，可继续使用该版本。',
  'insert-unknown': '链接是否生成尚未确认。再次提交会先核实结果。',
  'activation-unknown': '密码和启用状态待确认，请先核实链接。',
  'cleanup-unknown': '密码设置失败，未确认是否已移除链接，请核实后再试。',
  'read-unknown': '链接已创建，暂时无法读取。再次提交会先核实结果。',
  removed: '未查到上次创建的链接。请先核对分享管理，再确认用新地址创建。',
  changed: '本次设置或版本已更改。请先核实原链接，再确认创建新链接。',
  existing: '已找到上次创建的链接，请到分享管理核对设置。',
}

export class IncompleteShareCreation extends Error {
  readonly phase: CreationPhase
  readonly frozen?: FrozenVersion

  constructor(phase: CreationPhase, frozen?: FrozenVersion, cause?: unknown) {
    const prefix = frozen ? `已保存历史版本 V${frozen.versionNo}。` : ''

    const reason =
      cause instanceof Error && cause.message.includes('发布超时')
        ? '发布超时。'
        : ''

    super(prefix + reason + instructions[phase], { cause })
    this.phase = phase
    this.frozen = frozen
  }
}

export class UnknownActivationResult extends Error {}

export class ShareInsertRejected extends Error {}

export class SharePasswordRequired extends Error {
  constructor() {
    super('请先在编辑设置中设置访问密码，再启用链接')
  }
}

export function toggleError(error: unknown) {
  return error instanceof SharePasswordRequired ? error.message : '操作失败'
}
