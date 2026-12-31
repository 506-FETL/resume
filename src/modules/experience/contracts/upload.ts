import type { ExtractedExperienceFile } from './types'

type UploadRequest = {
  name: string
  conversationId?: string
} & (
  | {
      target: 'create'
      operationId: string
      sourceId?: never
      expectedVersionId?: never
    }
  | {
      target: 'replace'
      operationId?: never
      sourceId: string
      expectedVersionId: string
      rename?: boolean
    }
)

export type UploadCommand = UploadRequest &
  ({ text: string; file?: never } | { file: File; text?: never })

export type SaveOptions = UploadRequest & {
  extracted: ExtractedExperienceFile
  file?: File
  signal?: AbortSignal
}
