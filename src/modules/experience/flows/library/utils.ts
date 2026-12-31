import type { ExperienceSource } from '@/modules/experience/contracts/types'

export { KIND_LABEL } from '@/modules/experience/ui/labels'

export const STATUS_LABEL = {
  uploading: '保存中',
  'upload-failed': '保存失败',
  ready: '可使用',
  deleting: '删除未完成，可重试',
  'delete-failed': '删除失败，可重试',
}

export function sourceReference(source: ExperienceSource) {
  return source.currentVersionId
    ? {
        sourceId: source.id,
        versionId: source.currentVersionId,
        name: source.name,
      }
    : null
}

export function experienceError(error: unknown) {
  return error instanceof Error ? error.message : '暂时无法完成，请重试。'
}

const sourceDateFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

export function formatSourceDate(value: string) {
  return sourceDateFormatter.format(new Date(value))
}
