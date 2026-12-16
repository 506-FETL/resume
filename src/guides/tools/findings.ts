import type { Finding, KeywordHit } from './analyze'

export type ReportItem = Finding & { hits?: KeywordHit[] }

export function jobItems(hits: KeywordHit[], missing: string[]) {
  const items: ReportItem[] = []
  const quotes = new Map<number, KeywordHit[]>()

  if (missing.length)
    items.push({ title: '简历中未出现', detail: missing.join('、') })

  for (const hit of hits) {
    const group = quotes.get(hit.offset) ?? []

    group.push(hit)
    quotes.set(hit.offset, group)
  }

  for (const group of quotes.values()) {
    items.push({
      title: group.map((hit) => hit.title).join('、'),
      detail: group[0].detail,
      hits: group,
    })
  }

  return items
}

export function changes(
  previous: Set<string> | undefined,
  current: Set<string>,
) {
  if (!previous) return ''

  const added = [...current].filter((value) => !previous.has(value))
  const removed = [...previous].filter((value) => !current.has(value))

  return (
    [
      added.length ? '新增：' + added.join('、') : '',
      removed.length ? '不再出现：' + removed.join('、') : '',
    ]
      .filter(Boolean)
      .join('\n') || '与上次核对相比，出现的关键词没有变化。'
  )
}

function markMatches(element: HTMLElement, hits: KeywordHit[]) {
  const { detail } = hits[0]
  let end = 0

  for (const hit of [...hits].sort((a, b) => a.index - b.index)) {
    const start = Math.max(end, hit.index)
    const next = hit.index + hit.title.length

    if (next <= end) continue

    const mark = document.createElement('mark')

    mark.textContent = detail.slice(start, next)
    element.append(detail.slice(end, start), mark)
    end = next
  }

  element.append(detail.slice(end))
}

export function appendItem(
  list: HTMLElement,
  item: ReportItem,
  resume: HTMLTextAreaElement,
) {
  const term = document.createElement('dt')
  const evidence = document.createElement('dd')

  term.textContent = item.title

  if (item.hits) {
    const { offset } = item.hits[0]
    const locate = document.createElement('button')

    locate.type = 'button'
    locate.textContent = '定位原句'
    locate.setAttribute('aria-label', '定位原句，' + item.title)

    locate.addEventListener('click', () => {
      resume.focus({ preventScroll: true })
      resume.setSelectionRange(offset, offset + item.detail.length)
      resume.scrollIntoView({ block: 'center' })
    })

    term.append(locate)
    markMatches(evidence, item.hits)
  } else evidence.textContent = item.detail

  list.append(term, evidence)
}
