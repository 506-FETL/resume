import { sharePurposeDefaults } from '../domain/purpose'
import type {
  CreateShareOptions,
  CreateShareReleaseSource,
  ResolvedResumeShareRelease,
  ResumeShareRecord,
  SharePurpose,
} from '../contracts/share.types'

export interface CreationSettings {
  label: string | null
  expiresAt: string | null
  purpose: SharePurpose
  showPhone: boolean
  showEmail: boolean
  allowComments: boolean
  activate: boolean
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
  ): Promise<ResolvedResumeShareRelease>
  insert(
    resumeId: string,
    release: ResolvedResumeShareRelease,
    settings: CreationSettings,
  ): Promise<string>
  activate(
    shareId: string,
    settings: Pick<
      CreationSettings,
      'label' | 'expiresAt' | 'allowComments'
    > & { password: string; activate: true },
  ): Promise<void>
  read(shareId: string): Promise<ResumeShareRecord>
  remove(shareId: string): Promise<void>
}

export function bindReleaseCreation(ports: CreateReleasePorts) {
  return async function createResumeShareRelease(
    resumeId: string,
    release: CreateShareReleaseSource,
    options: CreateShareOptions = {},
  ): Promise<ResumeShareRecord> {
    if (!(await ports.currentUser())) throw new Error('用户未登录')

    const policy = {
      ...sharePurposeDefaults(options.purpose ?? 'review'),
      ...options,
    }

    const job = options.jobId ? await ports.readJob(options.jobId) : null

    if (job && job.resumeId !== resumeId)
      throw new Error('岗位准备中的简历已更换，请重新打开分享')

    if (
      release === 'saved-current' ||
      (policy.purpose === 'application' && release.source.kind === 'current')
    ) {
      if (policy.purpose !== 'application')
        throw new Error('只有正式投递分享可以创建固定版本')

      // 固定版本先落库。后续发布超时不能回滚已经保存的历史版本。
      release = await ports.freezeSaved(
        resumeId,
        job
          ? `用于投递${job.company}的版本`
          : options.label?.trim() || '用于正式投递的版本',
        job?.id ?? null,
      )
    }

    const label = options.label ?? null
    const expiresAt = options.expiresAt ?? null

    const shareId = await ports.insert(resumeId, release, {
      label,
      expiresAt,
      purpose: policy.purpose,
      showPhone: policy.showPhone,
      showEmail: policy.showEmail,
      allowComments: policy.allowComments,
      activate: !options.password,
    })

    try {
      if (options.password) {
        await ports.activate(shareId, {
          label,
          expiresAt,
          password: options.password,
          allowComments: policy.allowComments,
          activate: true,
        })
      }

      return await ports.read(shareId)
    } catch (error) {
      await ports.remove(shareId).catch(() => undefined)

      throw error
    }
  }
}
