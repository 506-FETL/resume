import type { ExperienceSourceMetadata } from '../contracts/types'

export type SourceMetadataState =
  | { status: 'loading' }
  | { status: 'ready'; source: ExperienceSourceMetadata }
  | { status: 'missing' }
  | { status: 'error'; error: string }
