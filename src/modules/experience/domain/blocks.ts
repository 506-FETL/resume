import { splitSourceText } from '../../../../supabase/functions/shared/text-blocks'
import type { ExperienceSourceBlock } from '../contracts/types'
import { EXPERIENCE_MAX_BLOCK_TEXT } from '../contracts/limits'

export function createExperienceBlocks(
  text: string,
  ranges: { start: number; end: number; page?: number }[],
): ExperienceSourceBlock[] {
  return splitSourceText(text, EXPERIENCE_MAX_BLOCK_TEXT, ranges)
}
