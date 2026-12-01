import { officeExtension } from '@/lib/experience-sources/file-view/office-format.mjs'
import { experiencePreviewKind } from '../../../../supabase/functions/shared/experience-file-formats'
import {
  PdfPreview,
  DocxPreview,
  SpreadsheetPreview,
  ImagePreview,
} from './viewers'

export function prepareOriginalViewer(kind: string) {
  switch (kind) {
    case 'pdf':
      return PdfPreview.preload()
    case 'docx':
      return DocxPreview.preload()
    case 'spreadsheet':
      return SpreadsheetPreview.preload()
    case 'image':
      return ImagePreview.preload()
  }
}

export function needsPagePreview(name: string, mime: string | null) {
  if (experiencePreviewKind(name)) return false

  return Boolean(
    officeExtension(name, mime) ||
    mime === 'application/pdf' ||
    /^image\/(?:png|jpeg|webp|gif|bmp|avif)$/i.test(mime ?? ''),
  )
}
