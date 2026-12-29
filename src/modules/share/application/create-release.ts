import { validateLinkSettings } from '../domain/link'
import { sharePurposeDefaults } from '../domain/purpose'
import { confirmsVersion, matchesSettings } from '../domain/receipt'
import {
  IncompleteShareCreation,
  ShareInsertRejected,
  ShareOperationChanged,
  type CreationSettings,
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
import type { createCreationJournal, PendingFreeze } from './creation-recovery'
import { selectPublication, type RecoveryPorts } from './publication-recovery'

export type PreparedFreeze = Omit<
  ResolvedResumeShareRelease,
  'source' | 'versionId' | 'documentRevision'
> & { freeze: PendingFreeze }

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
  projectFreeze(pending: PendingFreeze): Promise<PreparedFreeze>
  resolveSource(
    resumeId: string,
    input: CreateShareReleaseSource,
    assertCurrent: PublicationScope['assertCurrent'],
  ): Promise<ResolvedResumeShareRelease>
  issueToken(): string
  issueOperationId(): string
  insert(
    resumeId: string,
    release: ResolvedResumeShareRelease | PreparedFreeze,
    settings: CreationSettings & { token: string } & PublicationWrite,
    assertCurrent: PublicationScope['assertCurrent'],
  ): Promise<ResumeShareRecord>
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
  }

  return ports.projectFreeze(pending)
}

export function bindReleaseCreation(ports: CreateReleasePorts) {
  return async function createResumeShareRelease(
    resumeId: string,
    input: CreateShareReleaseSource,
    options: CreateShareOptions = {},
    context: CreationContext,
  ): Promise<ResumeShareRecord> {
    const { assertCurrent } = context

    const user = await ports.currentUser()

    if (!user) throw new Error('用户未登录')

    assertCurrent(user.id)

    const policy = {
      ...sharePurposeDefaults(options.purpose ?? 'review'),
      ...options,
    }

    validateLinkSettings(options)

    const job = options.jobId ? await ports.readJob(options.jobId) : null

    if (job) assertCurrent(user.id)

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
      password: options.password ?? null,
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
        !('freeze' in release) &&
        ((target.kind === 'history' &&
          (release.source.kind !== 'history' ||
            release.versionId !== target.versionId)) ||
          (target.kind === 'current' && release.source.kind !== 'current'))
      )
        throw new Error('分享版本已变化，请重新选择')

      assertCurrent(user.id)

      const token = ports.issueToken()

      if ('freeze' in release && attempt.receipt.phase === 'preparing')
        attempt.requestFreeze(release.freeze)

      const operationId = attempt.operationId ?? ports.issueOperationId()

      if (!('freeze' in release)) attempt.publish(token, operationId)

      const record = await ports.insert(
        resumeId,
        release,
        {
          ...settings,
          token,
          ownerId: user.id,
          operationId,
          jobId: target.jobId,
          fromFreeze: plan.kind === 'recover',
        },
        assertCurrent,
      )

      assertCurrent(record.user_id)

      if (
        attempt.receipt.phase === 'removed' ||
        record.resume_id !== resumeId ||
        record.user_id !== user.id ||
        record.token !== token ||
        !record.is_active ||
        record.has_password !== Boolean(settings.password) ||
        !matchesSettings(record, settings) ||
        ('freeze' in release
          ? record.source.kind !== 'history' ||
            record.versionId !== record.source.versionId
          : !confirmsVersion(record, release))
      )
        throw new Error('分享链接与提交版本不一致')

      attempt.finish('completed')

      if ('freeze' in release) context.invalidateVersions()

      // 先交付已确认的链接。若确认通知丢失，下一次发布会收到原操作的检查点。
      ports
        .acknowledge(operationId, 'published', record.settings_revision)
        .catch(() => {
          console.warn('分享已创建，下次提交时将重新核实')
        })

      return record
    } catch (error) {
      assertCurrent()

      if (
        error instanceof IncompleteShareCreation ||
        error instanceof ShareOperationChanged
      ) {
        attempt.finish('removed')

        if (error instanceof ShareOperationChanged)
          throw new IncompleteShareCreation('changed', undefined, error)

        throw error
      }
      if (
        error instanceof ShareInsertRejected &&
        (attempt.receipt.phase === 'insert-unknown' ||
          attempt.receipt.phase === 'freeze-unknown')
      )
        attempt.rejectLink()
      if (['preparing', 'removed', 'completed'].includes(attempt.receipt.phase))
        throw error

      throw attempt.incomplete(error)
    }
  }
}
