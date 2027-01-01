import { backgroundFailure } from '@/lib/diagnostics'
import { mobileNavigation } from '@/components/ui/sidebar/mobile-sidebar/load'

export function scheduleMobileNavigation() {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection

  if (connection?.saveData || document.hidden || mobileNavigation.ready) return

  function warm() {
    if (!document.hidden)
      mobileNavigation.load().catch(backgroundFailure.script)
  }

  if (typeof window.requestIdleCallback === 'function') {
    const idle = window.requestIdleCallback(warm)

    return () => window.cancelIdleCallback(idle)
  }

  const timer = window.setTimeout(warm, 32)

  return () => window.clearTimeout(timer)
}
