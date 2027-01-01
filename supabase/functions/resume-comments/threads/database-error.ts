import {
  CommentApiError,
  isRecord,
} from '../../shared/review/resume-comment-schema.ts'

export function mapDatabaseError(error: unknown): CommentApiError {
  if (error instanceof CommentApiError) return error

  if (isRecord(error) && (error.code === '40P01' || error.code === '40001'))
    return new CommentApiError(
      'database_deadlock',
      '请求发生并发冲突，请重试',
      409,
    )

  switch (isRecord(error) && error.message) {
    case 'stale_release':
      return new CommentApiError(
        'stale_release',
        '分享已发布新版本，请刷新后重试',
        409,
      )
    case 'stale_document':
      return new CommentApiError(
        'stale_document',
        '简历内容已变化，请重新选择文字',
        409,
      )
    case 'stale_revision':
      return new CommentApiError(
        'stale_revision',
        '评论已被其他人更新，请刷新后重试',
        409,
      )
    case 'invalid resume comment anchor':
    case 'invalid_selection':
      return new CommentApiError('invalid_selection', '评论选区已失效', 400)
    case 'unauthorized':
      return new CommentApiError('unauthorized', '没有权限执行此操作', 403)
    case 'reply parent must belong to the same thread':
    case 'not_found':
      return new CommentApiError('not_found', '目标不存在', 404)
    default:
      return new CommentApiError('unexpected', '评论服务暂时不可用', 500)
  }
}
