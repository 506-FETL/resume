import type { ExtractedExperienceFile } from './types'

interface NewSource {
  target: 'create'
  sourceId?: never
  expectedRevision?: never
  expectedName?: never
}

interface ExistingSource {
  sourceId: string
  expectedRevision: string
}

type UploadRequest = {
  operationId: string
  name: string
  conversationId?: string
} & (
  | NewSource
  | (ExistingSource & { target: 'replace'; expectedName?: never })
  | (ExistingSource & {
      target: 'replace-and-rename'
      expectedName: string
      file?: never
    })
)

export type UploadCommand = UploadRequest &
  ({ text: string; file?: never } | { file: File; text?: never })

export type SaveOptions = UploadRequest & {
  ownerId: string
  extracted: ExtractedExperienceFile
  file?: File
  signal?: AbortSignal
}
