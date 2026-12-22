import { createElement } from 'react'
import { loadEditor } from './load-editor'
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
  const { entries } = useResumePreviewStore.getState()

  const entry =
    entries[previewKey] ??
    entries[resumePreviewKey({ ...request, thumbnail: true })]

  setEditorOpening(
    entry && entry.status !== 'error'
      ? createElement(EditorOpening, { previewKey, request })
      : null,
  )

  loadEditor(request.resumeId)
}
