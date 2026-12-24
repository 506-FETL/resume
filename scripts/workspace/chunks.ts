import path from 'node:path'
import type { Rollup } from 'vite'
import { workspaceIcons, resumeIcons, authIcons, editorIcons } from './icons'
import { workspaceSources } from './chunk-sources'

export { workspaceSources }

const sourceChunks = new Map(
  Object.entries(workspaceSources).flatMap(([name, paths]) =>
    paths.map((file) => [file, name] as const),
  ),
)

function dependencyChunk(id: string) {
  if (
    /\/lucide-react\/dist\/esm\/(Icon|createLucideIcon|defaultAttributes|shared\/src\/utils)\.js$/.test(
      id,
    )
  )
    return 'ui-core'

  if (id.includes('/lucide-react/dist/esm/icons/')) {
    const icon = path.basename(id, '.js')

    if (icon === 'arrow-up' || icon === 'arrow-up-right') return 'ui-core'
    if (icon === 'user') return 'dropdown-menu'
    if (workspaceIcons.has(icon)) return 'workspace-ui'
    if (resumeIcons.has(icon)) return 'resume-icons'
    if (authIcons.has(icon)) return 'auth-icons'
    if (editorIcons.has(icon)) return 'editor-icons'

    return
  }

  if (/\/(framer-motion|motion-dom|motion-utils)\//.test(id))
    return 'workspace-motion'
  if (/\/(class-variance-authority|clsx|tailwind-merge)\//.test(id))
    return 'common-ui'
  if (id.includes('/zustand/')) return 'user-state'
  if (id.includes('/use-sync-external-store/')) {
    if (!id.includes('with-selector')) return 'user-state'
    if (id.includes('shim/')) return 'base-render'
  }
  if (/\/(tslib|@supabase|iceberg-js)\//.test(id)) return 'supabase'
  if (
    /\/(sonner|react-router|react-error-boundary|react-use-measure)\//.test(id)
  )
    return 'workspace-runtime'
  if (id.includes('/idb/')) return 'offline-resumes'
  if (id.startsWith('/lodash/')) return 'document-utils'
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
  if (!id.includes('/@radix-ui/')) return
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

type ModuleGraph = Parameters<Rollup.GetManualChunk>[1]

// 只跟随各入口实际解析到的依赖。抽屉和下拉菜单用的 Floating UI 版本可能不同。
// Item 也用到的基础渲染函数单独保留，避免普通列表提前下载整个抽屉。
function navigationChunks(graph: ModuleGraph) {
  const groups = new Map<string, string>()
  const ids = [...graph.getModuleIds()]

  function collect(id: string, name: string) {
    // 两个统一导出中还有组合框专属的定位、列表导航和按键检索。
    for (const child of graph.getModuleInfo(id)?.importedIds ?? []) {
      if (
        groups.has(child) ||
        (name === 'drawer' &&
          /\/(@floating-ui\/(core|dom|react-dom)\/|floating-ui-react\/hooks\/(useFloating(RootContext)?|useListNavigation|useTypeahead)\.)/.test(
            child,
          )) ||
        !/\/node_modules\/@(base-ui|floating-ui)\//.test(child)
      )
        continue

      groups.set(child, name)
      collect(child, name)
    }
  }

  for (const id of ids) {
    if (id.endsWith('/src/components/ui/item.tsx')) collect(id, 'base-render')
    if (id.includes('/node_modules/@radix-ui/react-popper/'))
      collect(id, 'popper')
  }

  for (const id of ids)
    if (id.endsWith('/src/components/ui/drawer.tsx')) collect(id, 'drawer')

  return groups
}

const navigation = new WeakMap<ModuleGraph, Map<string, string>>()

export function workspaceChunk(id: string, graph: ModuleGraph) {
  if (id === '/favicon.svg?inline') return 'workspace-ui'

  if (/\/node_modules\/@(base-ui|floating-ui)\//.test(id)) {
    let groups = navigation.get(graph)

    if (!groups) {
      groups = navigationChunks(graph)
      navigation.set(graph, groups)
    }

    return groups.get(id)
  }

  const modules = id.lastIndexOf('/node_modules/')

  if (modules >= 0)
    return dependencyChunk(id.slice(modules + '/node_modules'.length))

  const src = id.lastIndexOf('/src/')

  if (src < 0) return

  return workspaceSourceChunk(id.slice(src + 5))
}

export function workspaceSourceChunk(pathname: string) {
  const file = pathname.replace(/(?:\/index)?\.tsx?$/, '')

  // 保留独立、可重试的新增分包，加载器留在工作区。
  const addJob = 'pages/tracker/components/drawer/add-job'

  if (
    (file === addJob || file.startsWith(addJob + '/')) &&
    file !== addJob + '/load'
  )
    return 'tracker-add-job'

  if (file.startsWith('components/ui/file-upload/')) return 'file-upload'
  if (file.startsWith('modules/template/domain/declarative/'))
    return 'template-definition'
  if (file.startsWith('modules/resume/contracts/schema/form'))
    return 'resume-schema'

  // 首页入口经路由准备代码引用这个加载器，抽屉和工作台样式仍需延迟下载。
  if (file === 'components/ui/sidebar/mobile-sidebar/load') return
  if (file.startsWith('app/page-skeletons/')) return 'workspace-ui'
  if (
    file.startsWith('components/ui/sidebar/') &&
    file !== 'components/ui/sidebar/mobile-sidebar'
  )
    return 'workspace-ui'

  return sourceChunks.get(file)
}
