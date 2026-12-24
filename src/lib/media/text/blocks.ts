interface SourceBlock {
  id: string
  text: string
  start: number
  end: number
  page?: number
}

export function splitSourceText(
  text: string,
  limit: number,
  ranges: { start: number; end: number; page?: number }[],
): SourceBlock[] {
  if (!Number.isInteger(limit) || limit < 2)
    throw new RangeError('每块至少容纳两个 UTF-16 代码单元')

  const blocks: SourceBlock[] = []

  for (const range of ranges) {
    let start = range.start

    while (start < range.end) {
      let end = Math.min(start + limit, range.end)

      if (end < range.end) {
        const segment = text.slice(start, end)

        const boundary = Math.max(
          segment.lastIndexOf('\n'),
          segment.lastIndexOf('。'),
          segment.lastIndexOf('；'),
          segment.lastIndexOf(' '),
        )

        if (boundary > limit / 2) end = start + boundary + 1
        if (/^[\uDC00-\uDFFF]$/.test(text[end])) end--
      }

      const content = text.slice(start, end)

      if (content.trim()) {
        blocks.push({
          id: `b${String(blocks.length + 1).padStart(4, '0')}`,
          text: content,
          start,
          end,
          ...(range.page ? { page: range.page } : {}),
        })
      }

      start = end
    }
  }

  return blocks
}
