import {
  CommentApiError,
  isRecord,
} from '../../shared/review/resume-comment-schema.ts'

export function throwCollaborationRpcError(error: unknown): never {
  if (
    isRecord(error) &&
    typeof error.code === 'string' &&
    typeof error.message === 'string'
  ) {
    const mapping: Record<string, CommentApiError> = {
      '42501:unauthorized': new CommentApiError(
        'unauthorized',
        '协作会话已结束或不存在',
        401,
      ),
      'P0409:owner_must_host': new CommentApiError(
        'owner_must_host',
        '简历所有者应恢复为协作发起者',
        409,
      ),
      'P0409:collaboration_session_conflict': new CommentApiError(
        'collaboration_session_conflict',
        '协作会话标识已被占用',
        409,
      ),
      'P0409:session_id_retired': new CommentApiError(
        'session_id_retired',
        '协作会话标识已永久失效，请重新开启协作',
        409,
      ),
      'P0409:upgrade_required': new CommentApiError(
        'upgrade_required',
        '请刷新页面后重新开启实时协作',
        426,
      ),
      '22023:invalid_collaboration_claim': new CommentApiError(
        'not_found',
        '协作会话参数无效',
        400,
      ),
      '22023:invalid_member_claim': new CommentApiError(
        'not_found',
        '协作者成员租约无效',
        400,
      ),
    }

    const mapped = mapping[`${error.code}:${error.message}`]

    if (mapped) throw mapped
  }

  throw error
}
