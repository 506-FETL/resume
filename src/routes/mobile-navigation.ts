import { preloadComponent } from '@/lib/preload-component'

// 预热和首次触摸共用分包。此处不能静态引用抽屉、菜单或渲染器。
export const mobileNavigation = preloadComponent(
  () => import('@/components/ui/sidebar/mobile-sidebar'),
)

export function scheduleMobileNavigation() {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection

  if (connection?.saveData || document.hidden || mobileNavigation.ready) return

  function warm() {
    if (!document.hidden) mobileNavigation.load().catch(() => {})
  }

  if (typeof window.requestIdleCallback === 'function') {
    const idle = window.requestIdleCallback(warm)

    return () => window.cancelIdleCallback(idle)
  }

  const timer = window.setTimeout(warm, 32)

  return () => window.clearTimeout(timer)
}
