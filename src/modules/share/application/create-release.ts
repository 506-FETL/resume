import { VersionFreezeRejected } from '@/modules/resume/contracts/history'
import { validateLinkSettings } from '../domain/link'
import { sharePurposeDefaults } from '../domain/purpose'
import { confirmsVersion, matchesSettings } from '../domain/receipt'
import {
  IncompleteShareCreation,
  ShareActivationRejected,
  ShareInsertRejected,
  ShareOperationChanged,
  type CreationSettings,
  type FrozenVersion,
  type PublicationScope,
  type PublicationTarget,
  type PublicationWrite,
} from '../contracts/publication'
import type {
  CreateShareOptions,
  CreateShareReleaseSource,
  ResolvedResumeShareRelease,
  ResumeShareRecord,
} from '../contracts/share.types'
import type {
  createCreationJournal,
  CreationAttempt,
  PendingFreeze,
} from './creation-recovery'
import {
  acknowledge,
  selectPublication,
  type RecoveryPorts,
} from './publication-recovery'

interface FreezeProgress {
  assertCurrent(ownerId?: string): void
  onFrozen(version: FrozenVersion): void
}

export interface CreationContext extends PublicationScope {
  journal: ReturnType<typeof createCreationJournal>
  invalidateVersions(): void
}

interface CreateReleasePorts extends RecoveryPorts {
  currentUser(): Promise<{ id: string } | null>
  readJob(
    jobId: string,
  ): Promise<{ id: string; company: string; resumeId: string | null }>
  prepareFreeze(
    resumeId: string,
    versionName: string,
    companyId: string | null,
  ): Promise<PendingFreeze>
  freezeSaved(
    pending: PendingFreeze,
    progress: FreezeProgress,
  ): Promise<ResolvedResumeShareRelease>
  resolveSource(
    resumeId: string,
    input: CreateShareReleaseSource,
    assertCurrent: PublicationScope['assertCurrent'],
  ): Promise<ResolvedResumeShareRelease>
  issueToken(): string
  issueOperationId(): string
  insert(
    resumeId: string,
    release: ResolvedResumeShareRelease,
    settings: CreationSettings & { token: string } & PublicationWrite,
  ): Promise<string>
  activate(
    shareId: string,
    settings: { activationOperationId: string; password: string },
    assertCurrent?: PublicationScope['assertCurrent'],
  ): Promise<number>
  read(shareId: string): Promise<ResumeShareRecord>
  cancelPending(shareId: string, operationId: string): Promise<void>
}

type Plan = Awaited<ReturnType<typeof selectPublication>>

async function resolveFreeze(
  ports: CreateReleasePorts,
  context: CreationContext,
  plan: Plan,
  versionName: string,
) {
  const { attempt } = plan
  const { target, receipt } = attempt
  const { assertCurrent } = context

  if (plan.kind === 'recover') {
    const { checkpoint } = plan

    const release = await ports.recoverFrozen(target, checkpoint)

    assertCurrent(target.ownerId)

    if (
      release.source.kind !== 'history' ||
      release.versionId !== checkpoint.frozen.versionId ||
      release.source.versionId !== release.versionId ||
      (target.kind === 'history' && target.versionId !== release.versionId)
    )
      throw new IncompleteShareCreation('freeze-unavailable')

    attempt.confirmFreeze(checkpoint.operationId, release.source)
    context.invalidateVersions()

    return release
  }

  let pending: PendingFreeze

  if (receipt.phase === 'freeze-unknown') {
    pending = receipt.pendingFreeze
  } else {
    pending = await ports.prepareFreeze(
      target.resumeId,
      versionName,
      target.jobId ?? null,
    )

    assertCurrent(target.ownerId)

    if (
      pending.command.resumeId !== target.resumeId ||
      pending.command.companyId !== (target.jobId ?? null)
    )
      throw new Error('投递版本与当前简历或岗位不一致')

    if (plan.kind === 'restart') {
      pending = { ...pending, replaceOperationId: plan.replaceOperationId }
      plan.previous?.finish('removed')
    }

    attempt.requestFreeze(pending)
  }

  function onFrozen(version: FrozenVersion) {
    assertCurrent(target.ownerId)

    // 云端确认后立即释放快照并刷新候选，即使后面模板转换失败也不能重复冻结。
    if (attempt.confirmFreeze(pending.command.operationId, version))
      context.invalidateVersions()
  }

  try {
    const release = await ports.freezeSaved(pending, {
      assertCurrent,
      onFrozen,
    })

    assertCurrent(target.ownerId)

    if (
      release.source.kind !== 'history' ||
      release.source.versionId !== release.versionId
    )
      throw new Error('未收到固定版本')

    onFrozen(release.source)

    return release
  } catch (error) {
    assertCurrent()

    if (
      error instanceof VersionFreezeRejected &&
      attempt.receipt.phase === 'freeze-unknown'
    ) {
      if (error.reason === 'removed' || error.reason === 'conflict')
        attempt.invalidateFreeze()
      else if (receipt.phase !== 'freeze-unknown') attempt.finish('removed')
    }

    throw error
  }
}

async function activateCreatedLink(
  ports: CreateReleasePorts,
  context: CreationContext,
  attempt: CreationAttempt,
  shareId: string,
  password: string,
) {
  const { assertCurrent } = context
  const { receipt, frozen } = attempt

  if (receipt.phase !== 'insert-unknown') throw attempt.incomplete()

  attempt.trackLink('activation-unknown', shareId)

  try {
    return await ports.activate(
      shareId,
      { activationOperationId: receipt.operationId, password },
      assertCurrent,
    )
  } catch (error) {
    assertCurrent()

    // 只有明确拒绝才允许清理。未确认、切换账户或已由所有者处理时先核实。
    if (
      !(error instanceof ShareActivationRejected) ||
      attempt.receipt.phase !== 'activation-unknown'
    )
      throw error

    attempt.trackLink('cleanup-unknown', shareId)

    try {
      await ports.cancelPending(shareId, receipt.operationId)
    } catch {
      throw error
    }

    assertCurrent()
    attempt.finish('removed')
    await acknowledge(ports, context, receipt.operationId, 'removed', null)

    if (frozen) throw new IncompleteShareCreation('frozen', frozen, error)

    throw error
  }
}

async function insertLink(
  ports: CreateReleasePorts,
  context: CreationContext,
  attempt: CreationAttempt,
  release: ResolvedResumeShareRelease,
  settings: CreationSettings,
) {
  const { ownerId, resumeId, jobId } = attempt.target
  const operationId = attempt.operationId ?? ports.issueOperationId()
  const token = ports.issueToken()
  const { assertCurrent } = context
  const fromFreeze = Boolean(attempt.frozen)

  assertCurrent(ownerId)

  attempt.publish(token, operationId)

  try {
    return await ports.insert(resumeId, release, {
      ...settings,
      token,
      ownerId,
      operationId,
      jobId,
      fromFreeze,
    })
  } catch (error) {
    assertCurrent()

    if (error instanceof ShareInsertRejected) {
      if (error instanceof ShareOperationChanged) {
        attempt.finish('removed')

        throw new IncompleteShareCreation('changed', undefined, error)
      }

      attempt.rejectLink()
    }

    throw error
  }
}

async function publish(
  ports: CreateReleasePorts,
  context: CreationContext,
  attempt: CreationAttempt,
  release: ResolvedResumeShareRelease,
  settings: CreationSettings,
  password: string | null | undefined,
) {
  const { assertCurrent } = context
  const { target } = attempt

  const shareId = await insertLink(ports, context, attempt, release, settings)

  assertCurrent(target.ownerId)

  const activatedRevision = password
    ? await activateCreatedLink(ports, context, attempt, shareId, password)
    : undefined

  assertCurrent(target.ownerId)
  attempt.trackLink('read-unknown', shareId)

  const record = await ports.read(shareId)

  assertCurrent(record.user_id)

  const { receipt } = attempt

  if (receipt.phase !== 'read-unknown') throw attempt.incomplete()

  if (
    record.id !== shareId ||
    record.token !== receipt.token ||
    !matchesSettings(record, settings) ||
    record.resume_id !== target.resumeId ||
    record.user_id !== target.ownerId ||
    !record.is_active ||
    record.has_password !== Boolean(password) ||
    (activatedRevision !== undefined &&
      record.settings_revision !== activatedRevision) ||
    !confirmsVersion(record, release)
  )
    throw new Error('分享链接与提交版本不一致')

  attempt.finish('completed')

  await acknowledge(
    ports,
    context,
    receipt.operationId,
    'published',
    record.settings_revision,
  )

  return record
}

export function bindReleaseCreation(ports: CreateReleasePorts) {
  return async function createResumeShareRelease(
    resumeId: string,
    input: CreateShareReleaseSource,
    options: CreateShareOptions = {},
    context: CreationContext,
  ): Promise<ResumeShareRecord> {
    const { assertCurrent } = context

    assertCurrent()

    const user = await ports.currentUser()

    if (!user) throw new Error('用户未登录')

    assertCurrent(user.id)

    const policy = {
      ...sharePurposeDefaults(options.purpose ?? 'review'),
      ...options,
    }

    validateLinkSettings(options)

    const job = options.jobId ? await ports.readJob(options.jobId) : null

    assertCurrent(user.id)

    if (job && (job.id !== options.jobId || job.resumeId !== resumeId))
      throw new Error('岗位准备中的简历已更换，请重新打开分享')

    const freeze =
      policy.purpose === 'application' && input.selection.kind === 'current'

    const settings: CreationSettings = {
      label: options.label ?? null,
      expiresAt: options.expiresAt ?? null,
      purpose: policy.purpose,
      showPhone: policy.showPhone,
      showEmail: policy.showEmail,
      allowComments: policy.allowComments,
      activate: !options.password,
    }

    const target: PublicationTarget = {
      ownerId: user.id,
      resumeId,
      jobId: options.jobId,
      ...(freeze ? { kind: 'freeze' as const } : input.selection),
    }

    const plan = await selectPublication(ports, context, target, options)

    assertCurrent(user.id)

    const { attempt } = plan

    try {
      // 恢复先核实原操作。编辑器保存及历史正文读取只属于真正需要执行的新命令。
      if (
        freeze &&
        plan.kind !== 'recover' &&
        attempt.receipt.phase === 'preparing' &&
        input.getCurrentSource
      ) {
        await input.getCurrentSource(resumeId)
        assertCurrent(user.id)
      }

      const release =
        freeze || plan.kind === 'recover'
          ? await resolveFreeze(
              ports,
              context,
              plan,
              job
                ? `用于投递${job.company}的版本`
                : options.label?.trim() || '用于正式投递的版本',
            )
          : await ports.resolveSource(resumeId, input, assertCurrent)

      if (
        (target.kind === 'history' &&
          (release.source.kind !== 'history' ||
            release.versionId !== target.versionId ||
            release.source.versionId !== target.versionId)) ||
        (target.kind === 'current' && release.source.kind !== 'current')
      )
        throw new Error('分享版本已变化，请重新选择')

      assertCurrent(user.id)

      return await publish(
        ports,
        context,
        attempt,
        release,
        settings,
        options.password,
      )
    } catch (error) {
      assertCurrent()

      if (
        error instanceof IncompleteShareCreation ||
        (error instanceof VersionFreezeRejected &&
          attempt.receipt.phase === 'freeze-unknown')
      )
        throw error
      if (
        attempt.receipt.phase === 'preparing' ||
        attempt.receipt.phase === 'removed' ||
        attempt.receipt.phase === 'completed'
      )
        throw error

      throw attempt.incomplete(error)
    }
  }
}
