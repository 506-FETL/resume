import { backgroundFailure } from '@/lib/diagnostics'
import { loadDocumentManager } from '@/modules/resume/adapters/automerge/document-loader'
import { isCloudResumeId } from '@/modules/resume/contracts/identity'

// 确认导航后再准备编辑器。简历库另有可接续的预览。
export function loadEditor(resumeId: string) {
  if (isCloudResumeId(resumeId))
    loadDocumentManager().catch(backgroundFailure.script)

  import('@/pages/resume/editor').catch(backgroundFailure.script)

  import('@/pages/resume/editor/components/editor-workspace').catch(
    backgroundFailure.script,
  )
}
