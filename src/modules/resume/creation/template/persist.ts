import type {
  CreatedTemplateResume,
  PreparedResumeCreation,
  ResumeCreationPersistence,
} from '@/modules/resume/creation/contracts/creation'
import {
  CreationOutcomeUnknownError,
  CreationWriteRejected,
} from '@/modules/resume/creation/contracts/creation'

/** 首次提交只做插入。唯一键冲突或回包不明时再查原操作。 */
export async function persistPreparedResume(
  prepared: PreparedResumeCreation,
  persistence: ResumeCreationPersistence,
  isCurrent: () => boolean = () => true,
): Promise<CreatedTemplateResume> {
  if (!isCurrent())
    throw new CreationWriteRejected('创建目标已改变，请重新确认')

  try {
    return await persistence.insert(prepared)
  } catch (error) {
    if (error instanceof CreationWriteRejected) throw error
    if (!isCurrent()) throw new CreationOutcomeUnknownError(error)

    let created: CreatedTemplateResume | null

    try {
      created = await persistence.find(prepared)
    } catch (reason) {
      throw new CreationOutcomeUnknownError(reason)
    }

    if (created) return created

    // 请求超时后，写入事务可能仍在进行。一次空查询不能释放操作号。
    throw new CreationOutcomeUnknownError(error)
  }
}
