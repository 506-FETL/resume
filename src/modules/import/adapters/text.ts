export { textToResumeHtml } from '../domain/text'

function cleanText(text: string) {
  return text.replace(/\n{3,}/g, '\n\n').trim()
}

export function resumeHtmlToText(html: string): string {
  if (!html) return ''

  // HTML 解析器还会解码实体、归并回车并处理空字符。
  if (typeof html === 'string' && !/[<&\r]/.test(html) && !html.includes('\0'))
    return cleanText(html)

  const document = new DOMParser().parseFromString(html, 'text/html')

  document
    .querySelectorAll('script,style,template')
    .forEach((node) => node.remove())

  document.querySelectorAll('br').forEach((node) => node.replaceWith('\n'))

  document.querySelectorAll('p,div,li,h1,h2,h3,h4,tr').forEach((node) => {
    node.append('\n')
  })

  return cleanText(document.body.textContent ?? '')
}
