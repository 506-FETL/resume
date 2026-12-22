import { savedResumeSchema } from '../contracts/save'

export function confirmResumeSave(
  data: unknown,
  resumeId: string,
  changed: boolean,
) {
  const result = savedResumeSchema.safeParse(data)

  if (
    !result.success ||
    result.data.resume_id !== resumeId ||
    (changed && !result.data.updated_at)
  )
    throw new Error('未收到这份简历的保存结果，请重试')

  return result.data
}
