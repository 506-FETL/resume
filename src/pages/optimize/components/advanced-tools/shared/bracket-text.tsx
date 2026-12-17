import type { ReactNode } from 'react'

export function bracketText(
  text: string,
  render: (part: string, offset: number) => ReactNode,
) {
  const parts: ReactNode[] = []
  let start = 0

  for (const match of text.matchAll(/【[^【】\n]+】/g)) {
    parts.push(text.slice(start, match.index), render(match[0], match.index))
    start = match.index + match[0].length
  }

  parts.push(text.slice(start))

  return parts
}
