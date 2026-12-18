import type { PersistedResumeSnapshot } from '@/lib/schema/resume/persisted'
import '@fontsource-variable/noto-sans-sc/wght.css'

// 只让浏览器匹配首屏文字的 unicode-range，完整字体、图片与分页仍由排版器确认。
export async function warmPreviewFont(
  row: Record<string, unknown>,
  signal: AbortSignal,
) {
  if (signal.aborted || !document.fonts) return

  const data = row as Partial<PersistedResumeSnapshot>
  const family = data.font?.fontFamily

  if (family && family !== 'noto-sans-sc') return

  const text = [
    data.basics?.name,
    !data.visibility?.job_intent && data.job_intent?.jobIntent,
    !data.visibility?.edu_background &&
      data.edu_background?.items?.[0]?.hidden === false &&
      data.edu_background.items[0].schoolName,
    !data.visibility?.self_evaluation && data.self_evaluation?.content,
  ]
    .filter((part): part is string => typeof part === 'string')
    .map((part) => part.slice(0, 160).replace(/<[^>]*>/g, ''))
    .join(' ')

  if (!text.trim()) return

  const font = '400 16px "Noto Sans SC Variable"'
  const faces = await document.fonts.load(font, text)

  if (faces.length || signal.aborted) return

  // WebKit 的动态样式表可能在下一次绘制时才注册到 FontFaceSet。
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })

  if (!signal.aborted) await document.fonts.load(font, text)
}
