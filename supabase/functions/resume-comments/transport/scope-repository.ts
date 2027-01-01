import type { AdminClient } from '../types.ts'
import { CommentApiError } from '../../shared/review/resume-comment-schema.ts'

export async function resolveCurrentVersionId(
  admin: AdminClient,
  ownerUserId: string,
  resumeId: string,
) {
  const { data, error } = await admin
    .from('resume_config')
    .select('current_version_id')
    .eq('resume_id', resumeId)
    .eq('user_id', ownerUserId)
    .maybeSingle()

  if (error) throw error
  if (!data?.current_version_id)
    throw new CommentApiError('not_found', '简历当前版本不存在', 404)

  return data.current_version_id as number
}
