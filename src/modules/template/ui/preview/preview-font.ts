import type { ORDERType } from '@/modules/resume/contracts/snapshot'
import type { PersistedResumeSnapshot } from '@/modules/resume/contracts/schema/persisted'
import '@fontsource-variable/noto-sans-sc/wght.css'

function waitForStyle(link: HTMLLinkElement, signal: AbortSignal) {
  if (link.sheet || link.disabled) return

  return new Promise<void>((resolve) => {
    function finish() {
      link.removeEventListener('load', finish)
      link.removeEventListener('error', finish)
      signal.removeEventListener('abort', finish)
      resolve()
    }

    link.addEventListener('load', finish)
    link.addEventListener('error', finish)
    signal.addEventListener('abort', finish)
  })
}

// 只让浏览器匹配首屏文字的 unicode-range，完整字体、图片与分页仍由排版器确认。
export async function warmPreviewFont(
  row: Record<string, unknown>,
  signal: AbortSignal,
) {
  if (signal.aborted || !document.fonts) return

  const data = row as Partial<PersistedResumeSnapshot>
  const family = data.font?.fontFamily

  if (family && family !== 'noto-sans-sc') return

  // 从简历移除栏目后，快照仍会保留原文，不能用它预加载字形。
  function visible(key: ORDERType) {
    if (data.order && !data.order.includes(key)) return false

    return key === 'basics' || !data.visibility?.[key]
  }

  const text = [
    visible('basics') && data.basics?.name,
    visible('job_intent') && data.job_intent?.jobIntent,
    visible('edu_background') &&
      data.edu_background?.items?.[0]?.hidden === false &&
      data.edu_background.items[0].schoolName,
    visible('self_evaluation') && data.self_evaluation?.content,
  ]
    .filter((part): part is string => typeof part === 'string')
    .map((part) => part.slice(0, 160).replace(/<[^>]*>/g, ''))
    .join('')

  if (!text.trim()) return

  const font = '400 16px "Noto Sans SC Variable"'
  const faces = await document.fonts.load(font, text)

  if (faces.length || signal.aborted) return

  // WebKit 会等同批样式表到齐才注册字体，此前 fonts.ready 也可能已经完成。
  const styles = document.querySelectorAll<HTMLLinkElement>(
    'link[rel="stylesheet"]',
  )

  await Promise.all(Array.from(styles, (link) => waitForStyle(link, signal)))

  if (signal.aborted) return

  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })

  if (!signal.aborted) await document.fonts.load(font, text)
}
