import {
  countCommentGraphemes,
  normalizeCommentText,
  splitCommentGraphemes,
} from '../../../../../supabase/functions/shared/resume-comment-core.ts'

export { countCommentGraphemes, normalizeCommentText, splitCommentGraphemes }

const graphemeSegmenter = new Intl.Segmenter(undefined, {
  granularity: 'grapheme',
})

export function commentGraphemeBoundaries(value: string) {
  const offsets = Array.from(
    graphemeSegmenter.segment(value),
    (part) => part.index,
  )

  offsets.push(value.length)

  return offsets
}

export function graphemeSlice(
  value: string,
  start: number,
  end?: number,
): string {
  return splitCommentGraphemes(value).slice(start, end).join('')
}
