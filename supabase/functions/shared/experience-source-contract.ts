export const EXPERIENCE_EXTRACTOR_VERSION = 1

export const EXPERIENCE_MAX_BYTES = 10 * 1024 * 1024

export const EXPERIENCE_MAX_TEXT = 60000

export const EXPERIENCE_MAX_BLOCK_TEXT = 2400

export const EXPERIENCE_MAX_BLOCKS = 30000

export type ExperienceSourceKind =
  | 'file'
  | 'pdf'
  | 'docx'
  | 'text'
  | 'markdown'
  | 'paste'
  | 'image'
  | 'spreadsheet'

export type ExperienceSourceStatus =
  | 'uploading'
  | 'upload-failed'
  | 'ready'
  | 'deleting'
  | 'delete-failed'

export interface ExperienceSourceBlock {
  id: string
  text: string
  start: number
  end: number
  page?: number
}

export interface ExperienceSourceReference {
  sourceId: string
  versionId: string
  name: string
}

export interface ExperienceSourceRelation extends ExperienceSourceReference {
  currentVersionId: string | null
  updatedAt: string
}

export interface ExperienceRelationChange {
  sourceId: string
  versionId: string | null
}

export interface ExperienceSource {
  id: string
  conversationId?: string
  name: string
  kind: ExperienceSourceKind
  status: ExperienceSourceStatus
  currentVersionId: string | null
  previewText: string
  createdAt: string
  updatedAt: string
}

export type ExperienceSourceMetadata = Pick<
  ExperienceSource,
  'id' | 'conversationId' | 'name' | 'status' | 'currentVersionId' | 'updatedAt'
>

export interface ExtractedExperienceFile {
  text: string
  sourceName: string
  kind: 'paste' | 'file'
}

export interface ExperienceSourceVersion {
  id: string
  sourceId: string
  sourceName: string
  contentHash: string
  fileName: string | null
  fileMime: string | null
  fileSize: number | null
  extractorVersion: number
  textLength: number
  blockCount: number
  createdAt: string
}

export interface ExperienceSaveResult {
  source: ExperienceSource
  versionId: string
  reused: boolean
}

export interface ExperienceSourceReadResult {
  source: ExperienceSource
  version: ExperienceSourceVersion
  blocks: ExperienceSourceBlock[]
  hasMore: boolean
}

export interface ExperienceSearchMatch extends ExperienceSourceReference {
  block: ExperienceSourceBlock
  context: ExperienceSourceBlock[]
}

export async function hashExperienceBytes(data: BufferSource): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data))

  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
