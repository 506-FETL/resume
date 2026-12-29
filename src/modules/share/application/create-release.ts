import { validateLinkSettings } from '../domain/link'
import { sharePurposeDefaults } from '../domain/purpose'
import { confirmsVersion, matchesSettings } from '../domain/receipt'
import {
  IncompleteShareCreation,
  ShareInsertRejected,
  type CreationSettings,
  type PublicationScope,
  type PublicationWrite,
} from '../contracts/publication'
import type {
  CreateShareOptions,
  CreateShareReleaseSource,
  ResolvedResumeShareRelease,
  ResumeShareRecord,
} from '../contracts/share.types'
import type { ResumeSnapshot } from '@/modules/resume/contracts/history'

export type PreparedFreeze = Omit<
  ResolvedResumeShareRelease,
  'source' | 'versionId' | 'documentRevision'
> & { freeze: { snapshot: ResumeSnapshot; versionName: string } }

export interface CreationContext extends PublicationScope {
  pendingCreations: Map<string, string>
  invalidateVersions(): void
}

type CreationResult = ResumeShareRecord & { replayed?: boolean }

interface CreateReleasePorts {
  readJob(
    jobId: string,
  ): Promise<{ id: string; company: string; resumeId: string | null }>
  freeze(resumeId: string, versionName: string): Promise<PreparedFreeze>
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
  ): Promise<CreationResult>
}

export function bindReleaseCreation(ports: CreateReleasePorts) {
  return async function createResumeShareRelease(
    resumeId: string,
    input: CreateShareReleaseSource,
    options: CreateShareOptions = {},
    context: CreationContext,
  ): Promise<CreationResult> {
    const { assertCurrent, ownerId } = context

    assertCurrent()

    const policy = {
      ...sharePurposeDefaults(options.purpose ?? 'review'),
      ...options,
    }

    validateLinkSettings(options)

    const job = options.jobId ? await ports.readJob(options.jobId) : null

    if (job) assertCurrent()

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

    if (freeze && input.getCurrentSource) await input.getCurrentSource(resumeId)

    const release = freeze
      ? await ports.freeze(
          resumeId,
          job
            ? `用于投递${job.company}的版本`
            : options.label?.trim() || '用于正式投递的版本',
        )
      : await ports.resolveSource(resumeId, input, assertCurrent)

    const { selection } = input

    if (
      !('freeze' in release) &&
      (selection.kind !== release.source.kind ||
        (selection.kind === 'history' &&
          selection.versionId !== release.versionId))
    )
      throw new Error('分享版本已变化，请重新选择')

    assertCurrent()

    // 只有结果未知的请求需要重用操作号。重试时以服务端返回的原链接和设置为准。
    const target =
      selection.kind === 'history'
        ? selection.versionId
        : freeze
          ? 'freeze'
          : 'current'

    const key = `${resumeId}:${options.jobId ?? ''}:${target}`
    const { pendingCreations } = context
    const operationId = pendingCreations.get(key) ?? ports.issueOperationId()
    const token = ports.issueToken()

    try {
      const record = await ports.insert(
        resumeId,
        release,
        { ...settings, token, ownerId, operationId, jobId: options.jobId },
        assertCurrent,
      )

      assertCurrent()

      if (
        record.resume_id !== resumeId ||
        record.user_id !== ownerId ||
        (!record.replayed &&
          (record.token !== token ||
            !record.is_active ||
            record.has_password !== Boolean(settings.password) ||
            !matchesSettings(record, settings) ||
            ('freeze' in release
              ? record.source.kind !== 'history' ||
                record.versionId !== record.source.versionId
              : !confirmsVersion(record, release))))
      )
        throw new Error('分享链接与提交版本不一致')

      pendingCreations.delete(key)

      if (freeze) context.invalidateVersions()

      return record
    } catch (error) {
      assertCurrent()

      if (error instanceof ShareInsertRejected) throw error

      pendingCreations.set(key, operationId)

      throw new IncompleteShareCreation(error)
    }
  }
}
