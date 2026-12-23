import type { ExtractedExperienceFile } from '../contracts/types'
import {
  EXPERIENCE_EXTRACTOR_VERSION,
  EXPERIENCE_MAX_TEXT,
} from '../contracts/limits'
import { createExperienceBlocks } from './blocks'

class ExperienceTextError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
    this.name = 'ExperienceTextError'
  }
}

export function extractExperienceText(
  input: string,
  sourceName = '职业背景与经历',
): ExtractedExperienceFile {
  const text = input.replace(/\r\n?/g, '\n').trim()

  if (!text) throw new ExperienceTextError('empty', '请先填写资料内容。')
  if (text.length > EXPERIENCE_MAX_TEXT)
    throw new ExperienceTextError(
      'too-much-text',
      '文字超过 60000 字符，请删减后保存。',
    )

  const ranges = Array.from(
    text.matchAll(/[^\n]+(?:\n(?![\t ]*\n)[^\n]+)*/g),
    (match) => ({
      start: match.index,
      end: match.index + match[0].length,
    }),
  )

  return {
    text,
    sourceName,
    kind: 'paste',
    blocks: createExperienceBlocks(text, ranges),
    extractorVersion: EXPERIENCE_EXTRACTOR_VERSION,
  }
}
