import type { SharePurpose } from './share.types'

export interface CreationSettings {
  label: string | null
  expiresAt: string | null
  purpose: SharePurpose
  showPhone: boolean
  showEmail: boolean
  allowComments: boolean
  password: string | null
}

export interface PublicationScope {
  ownerId: string
  generation: number
  assertCurrent(ownerId?: string): void
}

export type PublicationWrite = {
  ownerId: string
  operationId: string
  jobId?: string
}

export class ShareChangeUnconfirmed extends Error {
  constructor(
    cause?: unknown,
    message = '未能核实链接的最新状态，请刷新后查看',
  ) {
    super(message, { cause })
  }
}

export class SharePublishTimeout extends ShareChangeUnconfirmed {
  constructor(message = '发布超时，请先查看链接的最新状态') {
    super(undefined, message)
  }
}

export class IncompleteShareCreation extends Error {
  constructor(cause?: unknown) {
    const reason = cause instanceof SharePublishTimeout ? '发布超时。' : ''

    super(reason + '尚未确认创建结果。请重试，已创建的链接不会重复生成。', {
      cause,
    })
  }
}

export class ShareSettingsConflict extends Error {
  constructor(message = '分享设置已变化，请查看最新状态后再操作') {
    super(message)
  }
}

export class ShareInsertRejected extends Error {}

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
