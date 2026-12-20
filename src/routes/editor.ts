import { createElement } from 'react'
import { loadDocumentManager } from '@/lib/automerge/document/load-manager'
import { isCloudResumeId } from '@/lib/resume-id'
import { EditorOpening } from '@/features/resume-preview/components/editor-opening'
import { useResumePreviewStore } from '@/features/resume-preview/preview-cache'
import {
  resumePreviewKey,
  type ResumePreviewRequest,
} from '@/features/resume-preview/preview-types'
import { setEditorOpening } from './editor-opening'

// 仅在确认导航后启动。文档和权限仍由编辑页读取，列表不预取其他简历。
export function prepareEditor(request: ResumePreviewRequest) {
  const previewKey = resumePreviewKey(request)
  const entry = useResumePreviewStore.getState().entries[previewKey]

  setEditorOpening(
    entry && entry.status !== 'error'
      ? createElement(EditorOpening, { previewKey, request })
      : null,
  )

  if (isCloudResumeId(request.resumeId)) loadDocumentManager().catch(() => {})

  import('@/pages/resume/editor').catch(() => {})
  import('@/pages/resume/editor/components/editor-workspace').catch(() => {})
}
