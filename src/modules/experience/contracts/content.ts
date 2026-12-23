import type { ExperienceSourceBlock, ExperienceSourceReadResult } from './types'

export interface ExperienceFileContent {
  text: string
  blocks: ExperienceSourceBlock[]
  warning?: string
}

export interface MaterialVersion {
  generation: number
  revision: number
}

export interface MaterialReader extends MaterialVersion {
  read(
    sourceId: string,
    versionId?: string,
    offset?: number,
    refresh?: boolean,
    blockIds?: string[],
    limit?: number,
  ): Promise<ExperienceSourceReadResult>
  original(sourceId: string, versionId: string): Promise<Blob>
}

export type ExperienceContentResult = ExperienceSourceReadResult & {
  warning?: string
}

export interface ReadExperienceOptions {
  sourceId: string
  versionId?: string
  offset?: number
  limit?: number
  all?: boolean
  blockIds?: string[]
  signal?: AbortSignal
  refresh?: boolean
  onMetadata?: (result: ExperienceSourceReadResult) => void
}

export type ReadExperienceContent = (
  options: ReadExperienceOptions,
) => Promise<ExperienceContentResult>
