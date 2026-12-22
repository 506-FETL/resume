import { loadDocumentManager } from '@/modules/resume/adapters/automerge/document/load-manager'
import { isCloudResumeId } from '@/modules/resume/domain/identity'

// 确认导航后再准备编辑器。简历库另有可接续的预览。
export function loadEditor(resumeId: string) {
  if (isCloudResumeId(resumeId)) loadDocumentManager().catch(() => {})

  import('@/pages/resume/editor').catch(() => {})
  import('@/pages/resume/editor/components/editor-workspace').catch(() => {})
}
