import { useEffect, useState } from 'react'
import type { preloadComponent } from '@/lib/loading/preload-component'

// 嵌套的 lazy 可能使已经下载的组件再等一轮骨架。分包就绪时直接交接，失败仍交给错误边界。
export function usePreloadedComponent<T>(
  source: ReturnType<typeof preloadComponent<T>>,
  enabled = true,
) {
  const [component, setComponent] = useState(() => source.ready)
  const [failure, setFailure] = useState<{ error: unknown }>()

  useEffect(() => {
    if (!enabled || component) return

    let active = true

    source.load().then(
      (module) => {
        if (active) setComponent(() => module.default)
      },
      (error: unknown) => {
        if (active) setFailure({ error })
      },
    )

    return () => {
      active = false
    }
  }, [component, enabled, source])

  if (failure) throw failure.error

  return component
}
