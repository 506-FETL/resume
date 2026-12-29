import {
  IncompleteShareCreation,
  type PublicationCheckpoint,
  type PublicationScope,
  type PublicationTarget,
} from '../contracts/publication'
import type {
  CreateShareOptions,
  ResolvedResumeShareRelease,
} from '../contracts/share.types'
import type {
  CreationAttempt,
  createCreationJournal,
} from './creation-recovery'

type FrozenCheckpoint = PublicationCheckpoint & { phase: 'frozen' }

export interface RecoveryPorts {
  inspect(target: PublicationTarget): Promise<PublicationCheckpoint | null>
  acknowledge(
    operationId: string,
    phase: 'published' | 'removed',
    settingsRevision: number | null,
  ): Promise<void>
  recoverFrozen(
    target: PublicationTarget,
    checkpoint: FrozenCheckpoint,
  ): Promise<ResolvedResumeShareRelease>
}

interface RecoveryContext extends PublicationScope {
  journal: ReturnType<typeof createCreationJournal>
}

type Plan =
  | { kind: 'continue'; attempt: CreationAttempt }
  | {
      kind: 'restart'
      attempt: CreationAttempt
      replaceOperationId: string
      previous?: CreationAttempt
    }
  | { kind: 'recover'; attempt: CreationAttempt; checkpoint: FrozenCheckpoint }

// 只在同一账户代次中恢复本地命令。跨窗口或设备时必须重新核对服务端，
// 所有显式选择都绑定用户刚才看到的操作号，查询失败不能当作空结果。
export async function selectPublication(
  ports: RecoveryPorts,
  context: RecoveryContext,
  target: PublicationTarget,
  options: CreateShareOptions,
): Promise<Plan> {
  const { journal, assertCurrent } = context
  const { recovery } = options
  const prior = journal.find(target)

  // 首次发布由写入事务检查跨设备的未确认操作。仅显式恢复或本机超时需要预读。
  if (!prior && !recovery)
    return { kind: 'continue', attempt: journal.begin(target) }

  const checkpoint = await ports.inspect(target)

  assertCurrent(target.ownerId)

  // 已发布或已失效只能由用户确认。读到状态、关闭弹窗以及旧选择均不消费回执。
  if (checkpoint && checkpoint.phase !== 'frozen') {
    prior?.finish('completed')

    throw new IncompleteShareCreation(
      checkpoint.phase === 'published' ? 'existing' : 'removed',
      undefined,
      undefined,
      checkpoint.operationId,
      checkpoint,
    )
  }

  if (prior && 'token' in prior.receipt) {
    // 原发布事务没有可确认的链接，决不能重发已有令牌或补激活。
    prior.finish('removed')

    if (!checkpoint) throw new IncompleteShareCreation('changed')
  }

  if (
    prior &&
    prior.operationId &&
    prior.operationId !== checkpoint?.operationId &&
    (checkpoint || prior.receipt.phase !== 'freeze-unknown')
  ) {
    prior.finish('removed')

    throw new IncompleteShareCreation('freeze-unavailable')
  }

  const pending = prior?.receipt.phase === 'freeze-unknown' ? prior : undefined
  const operationId = checkpoint?.operationId ?? pending?.operationId

  if (recovery) {
    if (!operationId || recovery.operationId !== operationId)
      throw new IncompleteShareCreation('freeze-unavailable')

    if (recovery.kind === 'replace' && target.kind === 'freeze')
      return {
        kind: 'restart',
        attempt: journal.begin(target),
        replaceOperationId: operationId,
        previous: prior,
      }

    if (
      checkpoint &&
      (recovery.kind === 'recover' || (recovery.kind === 'retry' && pending))
    ) {
      prior?.finish('removed')

      return { kind: 'recover', attempt: journal.begin(target), checkpoint }
    }

    if (recovery.kind === 'retry' && target.kind === 'freeze' && pending)
      return { kind: 'continue', attempt: pending }

    throw new IncompleteShareCreation('freeze-unavailable')
  }

  if (checkpoint) {
    throw new IncompleteShareCreation(
      'recovered',
      checkpoint.frozen,
      undefined,
      checkpoint.operationId,
    )
  }
  if (pending) throw pending.incomplete()

  return { kind: 'continue', attempt: journal.begin(target) }
}
