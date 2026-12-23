import { sharePurposeDefaults } from '../domain/purpose'
import {
  priorCreationAction,
  confirmsVersion,
  matchesSettings,
  creationIntent,
} from '../domain/receipt'
import {
  IncompleteShareCreation,
  ShareInsertRejected,
  UnknownActivationResult,
  type CreationSettings,
  type FrozenVersion,
  type PublicationScope,
} from '../contracts/publication'
import type {
  CreateShareOptions,
  CreateShareReleaseSource,
  ResolvedResumeShareRelease,
  ResumeShareRecord,
} from '../contracts/share.types'
import type {
  createCreationJournal,
  CreationReceipt,
} from './creation-recovery'

interface FreezeProgress {
  assertCurrent(ownerId?: string): void
  onFrozen(version: FrozenVersion): void
}

export interface CreationContext extends PublicationScope {
  journal: ReturnType<typeof createCreationJournal>
  invalidateVersions(): void
}

interface CreateReleasePorts {
  currentUser(): Promise<{ id: string } | null>
  readJob(
    jobId: string,
  ): Promise<{ id: string; company: string; resumeId: string | null }>
  freezeSaved(
    resumeId: string,
    versionName: string,
    companyId: string | null,
    progress: FreezeProgress,
  ): Promise<ResolvedResumeShareRelease>
  issueToken(): string
  findByToken(
    resumeId: string,
    token: string,
  ): Promise<ResumeShareRecord | undefined>
  insert(
    resumeId: string,
    release: ResolvedResumeShareRelease,
    settings: CreationSettings & { token: string },
  ): Promise<string>
  activate(
    shareId: string,
    settings: Pick<
      CreationSettings,
      'label' | 'expiresAt' | 'allowComments'
    > & { password: string; activate: true },
    assertCurrent?: PublicationScope['assertCurrent'],
  ): Promise<void>
  read(shareId: string): Promise<ResumeShareRecord>
  remove(shareId: string): Promise<void>
}

async function activateCreatedLink(
  ports: CreateReleasePorts,
  { assertCurrent, journal }: CreationContext,
  receipt: CreationReceipt,
  shareId: string,
  settings: CreationSettings,
  password: string,
) {
  receipt.phase = 'activation-unknown'

  try {
    await ports.activate(
      shareId,
      {
        label: settings.label,
        expiresAt: settings.expiresAt,
        password,
        allowComments: settings.allowComments,
        activate: true,
      },
      assertCurrent,
    )
  } catch (error) {
    assertCurrent()

    if (error instanceof UnknownActivationResult) throw error

    // 只有激活被明确拒绝，才清理此次创建的未启用链接。
    receipt.phase = 'cleanup-unknown'

    try {
      await ports.remove(shareId)
    } catch {
      throw error
    }

    receipt.phase = 'frozen'

    if (receipt.token) journal.releasePasswordLock(receipt.token)

    receipt.token = undefined

    if (!receipt.frozen) journal.finish(receipt)

    throw error
  }
}

export function bindReleaseCreation(ports: CreateReleasePorts) {
  return async function createResumeShareRelease(
    resumeId: string,
    input: CreateShareReleaseSource,
    options: CreateShareOptions = {},
    context: CreationContext,
  ): Promise<ResumeShareRecord> {
    const user = await ports.currentUser()

    if (!user) throw new Error('用户未登录')

    const { assertCurrent, journal } = context

    assertCurrent(user.id)

    const policy = {
      ...sharePurposeDefaults(options.purpose ?? 'review'),
      ...options,
    }

    const job = options.jobId ? await ports.readJob(options.jobId) : null

    assertCurrent()

    if (job && job.resumeId !== resumeId)
      throw new Error('岗位准备中的简历已更换，请重新打开分享')

    const freeze =
      input === 'saved-current' ||
      (policy.purpose === 'application' && input.source.kind === 'current')

    if (freeze && policy.purpose !== 'application')
      throw new Error('只有正式投递分享可以创建固定版本')

    const settings: CreationSettings = {
      label: options.label ?? null,
      expiresAt: options.expiresAt ?? null,
      purpose: policy.purpose,
      showPhone: policy.showPhone,
      showEmail: policy.showEmail,
      allowComments: policy.allowComments,
      activate: !options.password,
    }

    let prior = journal.find(
      resumeId,
      options.jobId,
      freeze ? undefined : input.versionId,
    )

    if (freeze && prior && options.restartFromCurrent) {
      // 用户明确改回最新内容。旧版本若被删除，不应继续劫持“最新”选项。
      if (prior.token) prior.detached = true
      else journal.finish(prior)

      prior = undefined
    }

    const retryingInsert = Boolean(prior?.token)

    const receipt: CreationReceipt = prior ?? {
      resumeId,
      jobId: options.jobId,
      phase: 'frozen',
    }

    function onFrozen(version: FrozenVersion) {
      assertCurrent()

      if (receipt.frozen) return

      receipt.frozen = version
      journal.remember(receipt)
      context.invalidateVersions()
    }

    try {
      let awaitingActivation: string | undefined

      // 创建回执丢失时先核实。查不到也可能是其他设备已删除，不能用旧地址再次插入。
      if (prior?.token && prior.target) {
        const record = await ports.findByToken(resumeId, prior.token)

        assertCurrent()

        const sameIntent =
          !freeze &&
          prior.intent === creationIntent(input, settings, options.jobId)

        if (!record || prior.phase === 'removed') {
          journal.finish(prior)

          const changed =
            prior.phase === 'insert-unknown' && !freeze && !sameIntent

          throw new IncompleteShareCreation(
            changed ? 'changed' : 'removed',
            prior.frozen,
          )
        }

        if (prior.requiresActivation) journal.protect(prior.token, record.id)

        const action = sameIntent
          ? priorCreationAction(record, {
              ownerId: user.id,
              resumeId,
              token: prior.token,
              target: prior.target,
              selected: input,
              settings,
              phase: prior.phase,
              requiresActivation: prior.requiresActivation,
            })
          : 'verify'

        if (action === 'activate') {
          awaitingActivation = record.id
        } else {
          journal.finish(receipt)

          if (action === 'confirmed') return record

          throw new IncompleteShareCreation('existing', prior.frozen)
        }
      }

      let release: ResolvedResumeShareRelease

      if (freeze) {
        if (prior?.frozen)
          throw new IncompleteShareCreation(prior.phase, prior.frozen)

        release = await ports.freezeSaved(
          resumeId,
          job
            ? `用于投递${job.company}的版本`
            : options.label?.trim() || '用于正式投递的版本',
          job?.id ?? null,
          { assertCurrent, onFrozen },
        )

        assertCurrent()

        if (release.source.kind !== 'history') throw new Error('未收到固定版本')

        onFrozen(release.source)
      } else {
        release = input
      }

      const token = receipt.token ?? ports.issueToken()

      receipt.token = token
      receipt.intent = creationIntent(release, settings, options.jobId)

      if (!settings.activate) journal.protect(token)

      receipt.requiresActivation = !settings.activate
      receipt.target = {
        versionId: release.versionId,
        source: release.source,
        documentRevision: release.documentRevision,
      }
      receipt.phase = 'insert-unknown'
      journal.remember(receipt)
      assertCurrent()

      const shareId =
        awaitingActivation ??
        (await ports.insert(resumeId, release, {
          ...settings,
          token,
        }))

      assertCurrent()

      if (options.password) {
        journal.protect(token, shareId)

        await activateCreatedLink(
          ports,
          context,
          receipt,
          shareId,
          settings,
          options.password,
        )
      }

      assertCurrent()
      receipt.phase = 'read-unknown'

      const record = await ports.read(shareId)

      assertCurrent(record.user_id)

      if (
        record.id !== shareId ||
        record.token !== token ||
        !matchesSettings(record, settings) ||
        record.resume_id !== resumeId ||
        record.user_id !== user.id ||
        !record.is_active ||
        record.has_password !== Boolean(options.password) ||
        !confirmsVersion(record, release)
      )
        throw new Error('分享链接与提交版本不一致')

      journal.finish(receipt)
      journal.releasePasswordLock(token)

      return record
    } catch (error) {
      assertCurrent()

      if (error instanceof IncompleteShareCreation) throw error
      if (error instanceof ShareInsertRejected && !retryingInsert) {
        receipt.phase = 'frozen'

        if (receipt.token) journal.releasePasswordLock(receipt.token)

        receipt.token = undefined

        if (!receipt.frozen) journal.finish(receipt)
      }
      if (!receipt.frozen && receipt.phase === 'frozen') throw error

      throw new IncompleteShareCreation(receipt.phase, receipt.frozen, error)
    }
  }
}
