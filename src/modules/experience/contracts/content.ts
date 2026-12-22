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
