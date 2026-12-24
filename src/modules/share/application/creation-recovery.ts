import type { FreezeShareVersionCommand } from '@/modules/resume/contracts/history'
import {
  IncompleteShareCreation,
  type FrozenVersion,
  type PublicationTarget,
} from '../contracts/publication'

export interface PendingFreeze {
  command: FreezeShareVersionCommand
  displayName: string | null
  replaceOperationId?: string
}

interface FrozenReceipt {
  operationId: string
  frozen: FrozenVersion
}

type LinkReceipt = { token: string } & (
  | FrozenReceipt
  | { operationId: string; frozen?: never }
) &
  (
    | { phase: 'insert-unknown' }
    | {
        phase: 'activation-unknown' | 'cleanup-unknown' | 'read-unknown'
        shareId: string
      }
  )

export type CreationReceipt =
  | { phase: 'preparing' }
  | { phase: 'freeze-unknown'; pendingFreeze: PendingFreeze; frozen?: never }
  | { phase: 'freeze-unavailable' }
  | ({ phase: 'frozen'; pendingFreeze?: never } & FrozenReceipt)
  | LinkReceipt
  | { phase: 'completed' | 'removed' }

// 保持同一操作的引用，使在途读取能看到并发删除。每次转换整体替换回执，
// 冻结确认后不再持有命令正文，链接阶段不再允许退回待冻结状态。
export class CreationAttempt {
  #receipt: CreationReceipt = { phase: 'preparing' }

  readonly target: PublicationTarget
  readonly #changed: (attempt: CreationAttempt) => void

  constructor(
    target: PublicationTarget,
    changed: (attempt: CreationAttempt) => void,
  ) {
    this.target = target
    this.#changed = changed
  }

  get receipt(): Readonly<CreationReceipt> {
    return this.#receipt
  }

  get operationId() {
    const receipt = this.#receipt

    if (receipt.phase === 'freeze-unknown')
      return receipt.pendingFreeze.command.operationId

    if ('operationId' in receipt) return receipt.operationId
  }

  get frozen() {
    return 'frozen' in this.#receipt ? this.#receipt.frozen : undefined
  }

  matches(target: PublicationTarget) {
    if (
      this.target.ownerId !== target.ownerId ||
      this.target.resumeId !== target.resumeId
    )
      return false
    if (target.kind === 'current') return this.target.kind === 'current'
    if (target.kind === 'freeze')
      return (
        this.target.jobId === target.jobId &&
        (this.target.kind === 'freeze' || Boolean(this.frozen))
      )

    // 选定历史版本后，版本身份固定。能否继续原岗位的冻结操作由服务端核实。

    return (
      this.frozen?.versionId === target.versionId ||
      (this.target.kind === 'history' &&
        this.target.versionId === target.versionId)
    )
  }

  #move(next: CreationReceipt) {
    this.#receipt = next
    this.#changed(this)
  }

  requestFreeze(pendingFreeze: PendingFreeze) {
    if (this.#receipt.phase !== 'preparing') throw this.incomplete()

    this.#move({ phase: 'freeze-unknown', pendingFreeze })
  }

  confirmFreeze(operationId: string, frozen: FrozenVersion) {
    const current = this.#receipt

    if (
      current.phase === 'frozen' &&
      current.operationId === operationId &&
      current.frozen.versionId === frozen.versionId
    )
      return false
    if (
      current.phase !== 'preparing' &&
      !(current.phase === 'freeze-unknown' && this.operationId === operationId)
    )
      throw this.incomplete()

    this.#move({ phase: 'frozen', operationId, frozen })

    return true
  }

  invalidateFreeze() {
    if (this.#receipt.phase !== 'freeze-unknown') throw this.incomplete()

    this.#move({ phase: 'freeze-unavailable' })
  }

  publish(token: string, operationId: string) {
    const receipt = this.#receipt

    if (receipt.phase !== 'preparing' && receipt.phase !== 'frozen')
      throw this.incomplete()

    const origin =
      receipt.phase === 'frozen'
        ? { operationId: receipt.operationId, frozen: receipt.frozen }
        : { operationId }

    this.#move({ ...origin, token, phase: 'insert-unknown' })
  }

  trackLink(
    phase: 'activation-unknown' | 'cleanup-unknown' | 'read-unknown',
    shareId: string,
  ) {
    const receipt = this.#receipt

    if (
      !('token' in receipt) ||
      ('shareId' in receipt && receipt.shareId !== shareId)
    )
      throw this.incomplete()
    if (phase === 'cleanup-unknown' && receipt.phase !== 'activation-unknown')
      throw this.incomplete()
    if (phase === 'activation-unknown' && receipt.phase !== 'insert-unknown')
      throw this.incomplete()
    if (
      phase === 'read-unknown' &&
      receipt.phase !== 'insert-unknown' &&
      receipt.phase !== 'activation-unknown'
    )
      throw this.incomplete()

    this.#move({ ...receipt, phase, shareId })
  }

  // 明确拒绝创建时保留已确认的历史，下一次发布使用新地址。
  rejectLink() {
    const receipt = this.#receipt

    if (receipt.phase !== 'insert-unknown') throw this.incomplete()
    if (receipt.frozen)
      this.#move({
        phase: 'frozen',
        operationId: receipt.operationId,
        frozen: receipt.frozen,
      })
    else this.finish('removed')
  }

  finish(phase: 'completed' | 'removed') {
    this.#move({ phase })
  }

  incomplete(cause?: unknown) {
    const { phase } = this.#receipt

    if (phase === 'preparing' || phase === 'completed')
      return new Error('分享操作状态已变更', { cause })

    return new IncompleteShareCreation(
      phase,
      this.frozen,
      cause,
      this.operationId,
    )
  }
}

export function createCreationJournal() {
  const attempts = new Set<CreationAttempt>()

  return {
    begin(target: PublicationTarget) {
      return new CreationAttempt(target, (attempt) => {
        const { phase } = attempt.receipt

        if (
          phase === 'completed' ||
          phase === 'removed' ||
          phase === 'freeze-unavailable'
        )
          attempts.delete(attempt)
        else attempts.add(attempt)
      })
    },
    removed(token: string) {
      for (const attempt of attempts) {
        const receipt = attempt.receipt

        if ('token' in receipt && receipt.token === token)
          attempt.finish('removed')
      }
    },
    find(target: PublicationTarget) {
      return Array.from(attempts).find((attempt) => attempt.matches(target))
    },
  }
}
