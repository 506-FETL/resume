import type { ExtractedExperienceFile } from './types'

export type SaveOptions = {
  operationId: string
  sourceId?: string
  conversationId?: string
  name: string
  extracted: ExtractedExperienceFile
  file?: File
  signal?: AbortSignal
  firstAttempt?: boolean
}
