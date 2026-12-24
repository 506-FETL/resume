import { loadResumeFontStyles } from './font-styles'

export async function waitForResumeFont(
  targetDocument: Document,
  familyName: string,
  weights: number[],
  source?: HTMLElement,
) {
  if (!targetDocument.fonts) throw new Error('当前浏览器不支持字体状态检测')

  await loadResumeFontStyles(targetDocument, familyName)

  // Safari 的字体就绪状态依赖样式与布局解析，先触发正文实际使用的字体分片加载。
  targetDocument.body.getBoundingClientRect()

  // 空格只能验证西文分片是否注册。按正文实际字重检查中文，避免打印时静默回退。
  const runs = new Map(weights.map((weight) => [weight, new Set([' '])]))

  if (source && targetDocument.defaultView) {
    const walker = targetDocument.createTreeWalker(source, NodeFilter.SHOW_TEXT)

    while (walker.nextNode()) {
      const node = walker.currentNode
      const parent = node.parentElement

      if (!parent || !node.nodeValue?.trim()) continue

      const style = targetDocument.defaultView.getComputedStyle(parent)

      if (!style.fontFamily.includes(familyName)) continue

      const weight = Number(style.fontWeight) || 400
      const characters = runs.get(weight) ?? new Set<string>([' '])

      for (const char of node.nodeValue) characters.add(char)
      runs.set(weight, characters)
    }
  }

  const requests = Array.from(runs, ([weight, characters]) => ({
    font: String(weight) + ' 16px "' + familyName + '"',
    text: [...characters].join(''),
  }))

  const loadedFaces = await Promise.all(
    requests.map(({ font, text }) => targetDocument.fonts.load(font, text)),
  )

  if (loadedFaces.some((faces) => faces.length === 0))
    throw new Error(`字体 ${familyName} 未注册`)

  await targetDocument.fonts.ready

  const ready = requests.every(({ font, text }) =>
    targetDocument.fonts.check(font, text),
  )

  if (!ready) throw new Error(`字体 ${familyName} 加载失败`)
}

export function nextAnimationFrame() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve())
  })
}

/** 图片解码完成前不发布稳定布局，打印副本执行相同门禁。 */
export async function waitForResumeImages(root: HTMLElement | Document) {
  await Promise.all(
    Array.from(root.querySelectorAll('img')).map(async (image) => {
      let timer: ReturnType<typeof setTimeout> | undefined

      try {
        await Promise.race([
          image.decode(),
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error('简历图片加载超时')),
              10000,
            )
          }),
        ])

        if (!image.naturalWidth || !image.naturalHeight)
          throw new Error('简历图片加载失败')
      } finally {
        clearTimeout(timer)
      }
    }),
  )
}
