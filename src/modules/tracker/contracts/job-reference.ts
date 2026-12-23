import type { ResumeType } from '@/modules/resume/contracts/schema/resume-type'

export interface JobContext {
  id: string
  userId: string
  company: string
  position: string
  /** undefined 表示尚未读取，空字符串表示已读取且内容为空。 */
  jdText?: string
  resumeId: string | null
  resumeType: ResumeType | null
  resumeName: string | null
}
