import { diffArrays, type ArrayChange } from 'diff'

const segmenter =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('zh-CN', { granularity: 'word' })
    : null

function tokens(value: string) {
  return segmenter
    ? Array.from(segmenter.segment(value), (part) => part.segment)
    : Array.from(value)
}

function segments(changes: ArrayChange<string>[], mark: 'added' | 'removed') {
  const skip = mark === 'added' ? 'removed' : 'added'
  let offset = 0

  return changes
    .filter((part) => !part[skip])
    .map((part) => {
      const text = part.value.join('')
      const start = offset

      offset += text.length

      return { text, start, changed: part[mark] }
    })
}

export function compareWords(before: string, after: string) {
  // 保留空白和换行。整段重写时回退到完整原文，限制长简历的比较开销。
  const changes =
    before && after && before.length + after.length <= 12000
      ? diffArrays(tokens(before), tokens(after), { maxEditLength: 256 })
      : undefined

  if (
    !changes ||
    !changes.some(
      (part) =>
        !part.added &&
        !part.removed &&
        part.value.some((word) => /[\p{L}\p{N}]/u.test(word)),
    )
  ) {
    return {
      before: [{ text: before, start: 0, changed: false }],
      after: [{ text: after, start: 0, changed: false }],
    }
  }

  return {
    before: segments(changes, 'removed'),
    after: segments(changes, 'added'),
  }
}
