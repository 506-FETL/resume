import type {
  CreatedTemplateResume,
  PreparedResumeCreation,
  ResumeCreationPersistence,
} from '@/modules/resume/creation/contracts/creation'
import {
  CreationLookupFailedError,
  CreationOutcomeUnknownError,
  CreationWriteRejected,
} from '@/modules/resume/creation/contracts/creation'

/** 查询失败不等于记录不存在；重试始终使用原身份且从不覆盖已创建内容。 */
export async function persistPreparedResume(
  prepared: PreparedResumeCreation,
  persistence: ResumeCreationPersistence,
  isCurrent: () => boolean = () => true,
): Promise<CreatedTemplateResume> {
  let existing: CreatedTemplateResume | null

  try {
    existing = await persistence.find(prepared)
  } catch (error) {
    throw new CreationLookupFailedError(error)
  }

  if (existing) return existing
  if (!isCurrent())
    throw new CreationWriteRejected('创建目标已改变，请重新确认')

  try {
    return await persistence.insert(prepared)
  } catch (error) {
    if (!isCurrent()) throw new CreationOutcomeUnknownError(error)

    let created: CreatedTemplateResume | null

    try {
      created = await persistence.find(prepared)
    } catch (reason) {
      throw new CreationOutcomeUnknownError(reason)
    }

    if (created) return created
    if (error instanceof CreationWriteRejected) throw error

    // 请求超时后，写入事务可能仍在进行。一次空查询不能释放操作号。
    throw new CreationOutcomeUnknownError(error)
  }
}
