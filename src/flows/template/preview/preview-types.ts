import { resumeReferenceDate } from '@/modules/resume/contracts/history'
import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'

export interface ResumePreviewRequest {
  accountId: string | null
  resumeId: string
  updatedAt: string
  referenceDate?: string
  thumbnail?: boolean
  templateBinding?: ResumeTemplateBinding | null
}

export interface ResumePreviewPaper {
  html: string
  width: number
  height: number
  objectUrls: string[]
  bytes: number
}

export type ResumePreviewEntry = {
  request: ReturnType<typeof capturePreviewDate>
  version: string
  attempt: number
} & (
  | { status: 'queued' | 'preparing' | 'generating' | 'error' }
  | { status: 'ready'; paper: ResumePreviewPaper }
)

export type RenderResumePreview = (
  thumbnail: boolean,
  signal: AbortSignal,
  retry: boolean,
) => Promise<ResumePreviewPaper>

export interface PreviewPreparation {
  readonly bytes: number
  ready: Promise<RenderResumePreview>
  warmFont: (signal: AbortSignal) => void
}

export type PrepareResumePreview = (
  request: ReturnType<typeof capturePreviewDate>,
  signal: AbortSignal,
) => PreviewPreparation

export function resumePreviewKey(
  request: ResumePreviewRequest,
  version = resumePreviewVersion(request),
): string {
  return request.thumbnail ? 'thumbnail:' + version : version
}

export function capturePreviewDate(request: ResumePreviewRequest) {
  return {
    ...request,
    referenceDate: request.referenceDate ?? resumeReferenceDate(new Date()),
  }
}

export function resumePreviewVersion(request: ResumePreviewRequest): string {
  const binding = request.templateBinding

  return JSON.stringify([
    request.accountId,
    request.resumeId,
    request.updatedAt,
    binding?.source,
    binding?.templateId,
    binding?.templateVersion,
    request.referenceDate ?? resumeReferenceDate(new Date()),
  ])
}

export function releasePreviewPaper(paper: ResumePreviewPaper) {
  paper.objectUrls.forEach((url) => URL.revokeObjectURL(url))
}
