import type { Rollup } from 'vite'
import { iconChunk } from './icons'
import { workspaceSourceChunk } from './chunk-sources'

function dependencyChunk(id: string) {
  if (
    /\/lucide-react\/dist\/esm\/(Icon|createLucideIcon|defaultAttributes|shared\/src\/utils)\.js$/.test(
      id,
    )
  )
    return 'ui-core'

  if (/\/(framer-motion|motion-dom|motion-utils)\//.test(id))
    return 'workspace-motion'
  if (/\/(class-variance-authority|clsx|tailwind-merge)\//.test(id))
    return 'common-ui'
  if (id.includes('/zustand/')) return 'user-state'
  if (id.includes('/use-sync-external-store/') && !id.includes('with-selector'))
    return 'user-state'
  if (/\/(tslib|@supabase|iceberg-js)\//.test(id)) return 'supabase'
  if (
    /\/(sonner|react-router|react-error-boundary|react-use-measure)\//.test(id)
  )
    return 'workspace-runtime'
  if (/\/@tanstack\/(?:react-query|query-core)\//.test(id)) return 'query-cache'
  if (id.includes('/idb/')) return 'offline-resumes'
  if (id.startsWith('/zod/')) return 'template-identity'
  if (/\/dayjs\/(dayjs\.min|plugin\/relativeTime|locale\/zh-cn)\.js/.test(id))
    return 'resume-cards'

  // 账户菜单、弹层和移动抽屉有独立的首次交互，保留各自的异步入口。
  if (
    /\/(aria-hidden|react-remove-scroll(-bar)?|use-callback-ref|use-sidecar|get-nonce|react-style-singleton)\//.test(
      id,
    )
  )
    return 'dialog'
  if (id.includes('/@floating-ui/')) return 'popper'
  if (!/\/@?radix-ui\//.test(id)) return
  if (/\/(number|react-use-previous)\//.test(id)) return 'tab-primitives'
  if (id.includes('/react-use-size/')) return 'common-ui'
  if (/\/react-(dropdown-menu|menu|avatar|use-is-hydrated)\//.test(id))
    return 'dropdown-menu'
  if (
    /\/react-(dialog|focus-scope|focus-guards|dismissable-layer|portal|use-escape-keydown)\//.test(
      id,
    )
  )
    return 'dialog'
  if (/\/react-(popper|arrow)\//.test(id)) return 'popper'
  if (id.includes('/react-separator/')) return 'workspace-ui'
  if (id.includes('/react-label/')) return 'form-fields'
  if (id.includes('/react-collapsible/')) return 'collapsible'
  if (
    /\/(primitive|react-(tabs|roving-focus|presence|slot|compose-refs|collection|direction|id|primitive|context|use-layout-effect|use-controllable-state|use-callback-ref))\//.test(
      id,
    )
  )
    return 'tab-primitives'
}

export const workspaceChunk: Rollup.GetManualChunk = (
  id,
  { getModuleInfo },
) => {
  if (id.includes('/lucide-react/dist/esm/icons/'))
    return iconChunk(id, getModuleInfo)
  if (id === '/favicon.svg?inline') return 'workspace-ui'

  const modules = id.lastIndexOf('/node_modules/')

  if (modules >= 0)
    return dependencyChunk(id.slice(modules + '/node_modules'.length))

  const src = id.lastIndexOf('/src/')

  if (src < 0) return

  return workspaceSourceChunk(id.slice(src + 5))
}
