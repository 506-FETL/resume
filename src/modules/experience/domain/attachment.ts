import {
  EXPERIENCE_EXTRACTOR_VERSION,
  EXPERIENCE_MAX_BYTES,
} from '../contracts/limits'
import type { ExtractedExperienceFile } from '../contracts/types'
import { ExperienceSourceError } from '../contracts/types'

export function prepareExperienceFile(file: {
  name: string
  size: number
}): ExtractedExperienceFile {
  if (file.size > EXPERIENCE_MAX_BYTES)
    throw new ExperienceSourceError('文件超过 10 MB，请重新选择。', 'too_large')

  return {
    text: '',
    blocks: [],
    kind: 'file',
    sourceName: file.name,
    extractorVersion: EXPERIENCE_EXTRACTOR_VERSION,
  }
}
