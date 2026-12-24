import ibmPlex from '@/styles/fonts/ibm-plex.css?url'
import wenkai from '@/styles/fonts/lxgw-wenkai.css?url'
import serif from '@/styles/fonts/noto-serif.css?url'
import xiaowei from '@/styles/fonts/zcool-xiaowei.css?url'
import {
  getFontFamilyCSS,
  getFontFamilyName,
  RESUME_FONT_FAMILIES as families,
} from '@/modules/resume/contracts/schema/config/font'

const styles = new Map([
  [families.ibmPlexSans, ibmPlex],
  [families.wenkai, wenkai],
  [families.serif, serif],
  [families.zcoolXiaowei, xiaowei],
])

function loadStylesheet(doc: Document, href: string) {
  // 打印副本会复制主文档的 link，复用已注册的样式和在途请求。
  const existing = doc.head.querySelector<HTMLLinkElement>(
    `link[rel="stylesheet"][href="${href}"]`,
  )

  if (existing?.sheet) return

  const link = existing ?? doc.createElement('link')

  return new Promise<void>((resolve, reject) => {
    link.addEventListener('load', () => resolve(), { once: true })

    link.addEventListener(
      'error',
      () => {
        link.remove()
        reject(new Error('简历字体样式加载失败，请重试'))
      },
      { once: true },
    )

    if (!existing) {
      link.rel = 'stylesheet'
      link.href = href
      doc.head.append(link)
    }
  })
}

export function loadResumeFontStyles(doc: Document, familyName: string) {
  const font = [...styles.keys()].find(
    (key) => getFontFamilyName(key) === familyName,
  )

  if (!font) return

  const stack = getFontFamilyCSS(font)

  return Promise.all(
    [...styles]
      .filter(([key]) => stack.includes(getFontFamilyName(key)))
      .map(([, url]) => loadStylesheet(doc, url)),
  )
}
