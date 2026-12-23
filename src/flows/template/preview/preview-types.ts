import type { ResumeTemplateBinding } from '@/modules/resume/contracts/schema/template-binding'

export interface ResumePreviewRequest {
  accountId: string | null
  resumeId: string
  updatedAt: string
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
  request: ResumePreviewRequest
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
  request: ResumePreviewRequest,
  signal: AbortSignal,
) => PreviewPreparation

export function resumePreviewKey(
  request: ResumePreviewRequest,
  version = resumePreviewVersion(request),
): string {
  return request.thumbnail ? 'thumbnail:' + version : version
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
    new Date().toISOString().slice(0, 10),
  ])
}

export function releasePreviewPaper(paper: ResumePreviewPaper) {
  paper.objectUrls.forEach((url) => URL.revokeObjectURL(url))
}
