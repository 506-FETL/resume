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

// 实时链接跟随当前版本，保存一份历史后仍是同一目标。冻结意图区分岗位，历史按版本匹配。
export type PublicationTarget = {
  ownerId: string
  resumeId: string
  jobId?: string
} & (
  | { kind: 'current' }
  | { kind: 'freeze' }
  | { kind: 'history'; versionId: number }
)

export type LinkCheckpoint = { operationId: string } & (
  | { phase: 'removed' }
  | {
      phase: 'published'
      shareId: string
      label: string | null
      createdAt: string
      active: boolean
      archivedAt: string | null
      expiresAt: string | null
      passwordPending: boolean
      settingsRevision: number
    }
)

export type PublicationCheckpoint =
  | LinkCheckpoint
  | {
      operationId: string
      phase: 'frozen'
      frozen: FrozenVersion
      displayName: string | null
    }

export type PublicationWrite = {
  ownerId: string
  operationId: string
  jobId?: string
  fromFreeze: boolean
}

export type CreationPhase =
  | 'recovered'
  | 'freeze-unknown'
  | 'freeze-unavailable'
  | 'frozen'
  | 'insert-unknown'
  | 'activation-unknown'
  | 'cleanup-unknown'
  | 'read-unknown'
  | 'existing'
  | 'removed'
  | 'changed'

const instructions: Record<CreationPhase, string> = {
  recovered: '上次投递还没创建链接。可沿用这份原稿，或另存最新内容。',
  'freeze-unknown':
    '上次投递的版本尚未确认。继续原稿将按当前设置创建链接，改用最新内容会另存版本。',
  'freeze-unavailable': '原投递版本已变更或删除，请重新选择版本。',
  frozen: '链接未创建，可继续使用该版本。',
  'insert-unknown': '链接是否生成尚未确认。再次提交会先核实结果。',
  'activation-unknown': '密码和启用状态待确认，请先核实链接。',
  'cleanup-unknown': '密码设置失败，未确认是否已移除链接，请核实后再试。',
  'read-unknown': '链接已创建，暂时无法读取。再次提交会先核实结果。',
  removed: '上次的链接或投递版本已不可用。请先核对，再决定是否重新创建。',
  changed: '本次设置或版本已更改。请先核实原链接，再确认创建新链接。',
  existing: '已找到上次创建的链接，请到分享管理核对设置。',
}

export class SharePublishTimeout extends Error {
  constructor(message = '发布超时，请稍后重试') {
    super(message)
  }
}

export class IncompleteShareCreation extends Error {
  get mayHaveChangedLinks() {
    return (
      this.phase !== 'recovered' &&
      this.phase !== 'frozen' &&
      this.phase !== 'freeze-unknown' &&
      this.phase !== 'freeze-unavailable'
    )
  }

  readonly phase: CreationPhase
  readonly frozen?: FrozenVersion

  readonly checkpoint?: LinkCheckpoint
  readonly operationId?: string
  get resumeAction() {
    if (!this.operationId) return
    if (this.phase === 'recovered' || this.phase === 'frozen')
      return { kind: 'recover' as const, operationId: this.operationId }
    if (this.phase === 'freeze-unknown')
      return { kind: 'retry' as const, operationId: this.operationId }
  }

  get replaceAction() {
    if (!this.operationId || !this.resumeAction) return

    return { kind: 'replace' as const, operationId: this.operationId }
  }

  constructor(
    phase: CreationPhase,
    frozen?: FrozenVersion,
    cause?: unknown,
    operationId?: string,
    checkpoint?: LinkCheckpoint,
  ) {
    const prefix = frozen ? `已保存历史版本 V${frozen.versionNo}。` : ''

    const reason = cause instanceof SharePublishTimeout ? '发布超时。' : ''

    super(prefix + reason + instructions[phase], { cause })
    this.checkpoint = checkpoint
    this.operationId = operationId
    this.phase = phase
    this.frozen = frozen
  }
}

export class UnknownActivationResult extends Error {}

export class ShareSettingsConflict extends Error {
  constructor() {
    super('分享设置已变化，请查看最新状态后再操作')
  }
}

export class ShareChangeUnconfirmed extends Error {
  constructor(cause?: unknown) {
    super('未能核实链接的最新状态，请刷新后查看', { cause })
  }
}

export class ShareInsertRejected extends Error {}

export class ShareOperationChanged extends ShareInsertRejected {}

export class ShareActivationRejected extends Error {}

// 待设密可以在管理页继续处理，不能触发创建失败后的删除。
export class SharePasswordRequired extends Error {
  constructor() {
    super('请先在编辑设置中设置访问密码，再启用链接')
  }
}

export function toggleError(error: unknown) {
  return error instanceof ShareSettingsConflict ||
    error instanceof SharePasswordRequired ||
    error instanceof ShareChangeUnconfirmed
    ? error.message
    : '操作失败'
}
