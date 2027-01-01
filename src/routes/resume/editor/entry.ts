import { createElement } from 'react'
import { loadEditor } from './load'
import { EditorOpening } from '@/modules/template/flows/preview/components/editor-opening'
import { useResumePreviewStore } from '@/modules/template/flows/preview/preview-cache'
import {
  capturePreviewDate,
  resumePreviewKey,
  type ResumePreviewRequest,
} from '@/modules/template/flows/preview/preview-types'
import { setEditorOpening } from './opening'

// 仅在确认导航后启动。文档和权限仍由编辑页读取，列表不预取其他简历。
export function prepareEditor(input: ResumePreviewRequest) {
  const request = capturePreviewDate(input)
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
