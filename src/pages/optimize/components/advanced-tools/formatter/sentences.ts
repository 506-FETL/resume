import { diffArrays } from 'diff'
import type { Suggestion } from '@/pages/optimize/types'
import { resumeHtmlToText } from '@/modules/import/adapters/text'

function sentences(value: unknown, html: boolean) {
  const text = String(value ?? '')

  return (html ? resumeHtmlToText(text) : text)
    .split(/\n+|(?<=[。！？])|(?<=[.!?])\s+/u)
    .filter((line) => line.trim())
}

export function changedSentences(suggestion: Suggestion) {
  const { before, after, valueType } = suggestion
  const html = valueType === 'html_string'
  const from = sentences(before, html)
  const to = sentences(after, html)
  const chunks = diffArrays(from, to)

  return {
    from: chunks.filter((c) => c.removed).flatMap((c) => c.value),
    to: chunks.filter((c) => c.added).flatMap((c) => c.value),
  }
}

// 只有能唯一定位到完整纯文本段落才做局部编辑。含行内格式、重复句时保留富文本编辑器。
export function editablePassages(suggestion: Suggestion) {
  if (
    suggestion.valueType !== 'html_string' ||
    typeof suggestion.before !== 'string'
  )
    return []

  const { from } = changedSentences(suggestion)
  const doc = new DOMParser().parseFromString(suggestion.before, 'text/html')
  const nodes = Array.from(doc.body.querySelectorAll('p,li:not(:has(p))'))

  const indices = from.map((text) =>
    nodes.findIndex((n) => n.textContent === text),
  )

  if (
    indices.some(
      (i) =>
        i < 0 ||
        nodes[i].children.length ||
        nodes.filter((n) => n.textContent === nodes[i].textContent).length !==
          1,
    )
  )
    return []

  return indices
}

export function passageFields(html: string, indices: number[]) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const nodes = doc.body.querySelectorAll('p,li:not(:has(p))')

  return indices.map((index) => ({
    index,
    text: nodes[index].textContent ?? '',
    replace: (next: string) => {
      nodes[index].textContent = next

      return doc.body.innerHTML
    },
  }))
}
