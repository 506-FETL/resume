/** 只生成段落与换行，原文中的 HTML 始终作为文字显示。 */
export function textToResumeHtml(text: string): string {
  if (!text.trim()) return ''

  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

  return escaped
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((paragraph) => `<p>${paragraph.replace(/\n/g, '<br>')}</p>`)
    .join('')
}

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
