import path from 'node:path'
import type { Rollup } from 'vite'
import { workspaceIcons, resumeIcons, authIcons, editorIcons } from './icons'

// 按生产包实测的共用范围分组。直达公开页也需要按钮，不能从这里引入工作台。
export const workspaceSources: Record<string, string[]> = {
  // 首页和应用都需要的微型依赖，和按钮样式合并工具分开，避免首页拉入 tailwind-merge。
  'ui-core': ['lib/motion', 'hooks/rendering/use-reduced-motion'],
  'common-ui': [
    'components/ui/button',
    'lib/utils',
    'lib/styles/merge-classes',
  ],
  'user-state': [
    'store/user',
    'modules/creation/application/initialization-handoff',
    'modules/workspace/adapters/changes',
    'flows/workspace/changes',
    'store/resume/current',
    'modules/library/adapters/recent',
    'modules/resume/application/read-events',
  ],
  // 认证不能等待统计和离线数据库。两个直达入口已提前发现这个轻量分包。
  'first-resume': [
    'flows/workspace/start/browser',
    'flows/workspace/start/transport',
    'flows/workspace/start/stream',
    'flows/workspace/start/query',
    'modules/workspace/contracts/dashboard-query',
    'routes/workspace/first-resume',
    'flows/resume/first-open/handoff',
    'store/resume-library/selection/empty',
  ],
  'workspace-session': [
    'flows/identity/components/auth-session',
    'flows/identity/components/auth-session/subscription',
    'lib/transport/supabase/client',
    'app/integrations/github-stars',
    'modules/resume/adapters/supabase/read-owned-row',
    'modules/identity/adapters/supabase/profile',
  ],
  'workspace-ui': [
    'components/ui/portal-container',
    'components/ui/spinner.css',
    'flows/workspace/dashboard/layout/style.css',
    'modules/resume/ui/history/layout.css',
    'flows/model/components/quota/scale.css',
    'flows/resume/first-open/library-skeleton/gallery.css',
    'flows/template/catalog/components/gallery-layout/gallery.css',
    'flows/model/components/quota/utils',
    'flows/model/components/quota/skeleton',
    'app/route-skeleton',
    'flows/identity/components/auth-form/layout',
    'app/layout/workspace/header/header-layout',
    'app/layout/workspace/navigation/const',
    'components/ui/breadcrumb',
    'flows/resume/first-open/library-layout',
    'flows/resume/first-open/library-heading',
    'modules/optimization/ui/workspace/layout',
    'flows/share/reading-layout',
    'flows/resume/first-open/library-skeleton',
    'app/workspace-intro',
    'app/workspace-intro/stationery.svg?url',
    'components/page-loading',
    'flows/workspace/dashboard/layout',
    'flows/workspace/dashboard/skeleton',
    'flows/template/catalog/components/gallery-layout',
    'modules/identity/ui/profile/profile-layout',
    'modules/identity/ui/profile/preferences-card',
    'flows/experience/library/library-controls',
    'flows/experience/original-preview/placeholder',
    'modules/experience/ui/appearance',
    'flows/share/const',
    'modules/tracker/ui/status',
    'modules/tracker/domain/process/status',
    'components/motion/animated-content',
    'components/motion/presence-item',
    'components/layout/page-layout',
    'app/layout/sidebar-preference',
    'app/layout/auth-layout',
    'components/theme-provider',
    'components/deferred-content',
    'components/deferred-dialog',
    'components/deferred-dialog/opening-feedback',
    'components/loading-skeleton',
    'hooks/a11y/use-dialog-opener',
    'hooks/rendering/use-shared-layout-id',
    'hooks/timing/use-delayed-busy',
    'hooks/loading/use-preloaded-component',
    'hooks/viewport/use-mobile',
    'hooks/timing/use-debounce',
    'app/navigation/hooks/use-breadcrumbs',
    'store/assistant/preferences/canvas-preferences',
    'store/assistant/preferences/preferences',
    'store/upgrade-dialog',
    'components/ui/alert',
    'components/ui/input',
    'components/ui/input-group',
    'components/ui/spinner',
    'components/ui/tabs',
    'components/ui/textarea',
    'components/ui/skeleton',
    'components/ui/badge',
    'components/ui/separator',
    'components/ui/animated-theme-toggler',
  ],
  'library-card': [
    'pages/resume/components/resume-card',
    'pages/resume/components/resume-card/card-actions',
    'pages/resume/components/resume-card/variant-details',
  ],
  'library-dialogs': [
    'pages/resume/components/resume-card/dialogs',
    'pages/resume/components/resume-card/preview-dialog',
    'pages/resume/components/delete-resume-dialog',
    'pages/resume/components/edit-resume-dialog',
  ],
  'navigation-state': [
    'routes/assistant/navigation',
    'app/updates/use-changelog-status',
    'flows/identity/hooks/use-current-user',
    'store/changelog',
    'routes/updates/changelog-release',
  ],
  drawer: ['components/ui/drawer', 'components/ui/sidebar/mobile-sidebar'],
  'dropdown-menu': [
    'components/ui/dropdown-menu',
    'components/ui/avatar',
    'flows/identity/components/current-user-avatar',
  ],
  dialog: ['components/ui/dialog'],
  popper: ['lib/motion-behaviors/popper-animation'],
  collapsible: ['components/ui/collapsible'],
  'dashboard-data': [
    'modules/workspace/adapters/dashboard-cards',
    'modules/workspace/adapters/insights',
    'modules/library/adapters/indexeddb/dashboard',
    'pages/index/store',
    'pages/index/opening-cards',
    'pages/index/recent-cards',
    'pages/index/utils',
    'pages/index/hooks/dashboard-insights/resource-store',
    'pages/index/hooks/dashboard-insights/jobs',
    'pages/index/hooks/dashboard-insights/queries',
    'pages/index/hooks/dashboard-insights/resources',
  ],
  'ats-summary': [
    'modules/tracker/domain/process/follow-up',
    'modules/optimization/domain/ats/constants',
    'modules/optimization/domain/ats/result/values',
    'modules/optimization/domain/ats/rating',
  ],
  'offline-resumes': [
    'modules/resume/contracts/schema/resume-type',
    'modules/resume/contracts/fields',
    'modules/resume/adapters/indexeddb/storage/database',
    'modules/template/domain/list-binding',
    'modules/resume/contracts/schema/template-binding',
  ],
  'resume-cards': [
    'flows/resume/creation/hooks/use-creation-dialog',
    'modules/resume/adapters/automerge/document/load-manager',
    'modules/resume/contracts/persisted-fields',
    'modules/optimization/adapters/preparation/storage',
    'routes/tracker/job-context-url',
    'utils/date',
    'components/ui/empty',
  ],
  'resume-list-data': [
    'modules/library/adapters/supabase/library',
    'modules/resume/adapters/supabase/config',
    'modules/resume/adapters/indexeddb/queries',
    'modules/library/adapters/indexeddb/library-index',
    'utils/error',
  ],
  'form-fields': [
    'components/ui/field',
    'components/ui/label',
    'modules/identity/application/auth/redirect',
    'flows/identity/hooks/use-redirect',
  ],
  'job-context-data': [
    'flows/tracker/components/job-context/bar',
    'store/tracker/job-context',
    'modules/tracker/application/job-context',
    'modules/tracker/adapters/tracker-companies',
  ],
  'template-definition': [
    'modules/template/domain/definition-schema',
    'modules/template/domain/share',
  ],
  'template-source': [
    'modules/template/adapters/source',
    'modules/template/adapters/source/resources/assets',
    'modules/template/adapters/source/transport/remote',
    'modules/template/adapters/source/catalog/preview-url',
    'modules/template/adapters/source/resources/resource-envelope',
  ],
  'template-store': [
    'store/resume-template',
    'store/resume-template/catalog',
    'store/resume-template/resource-bytes',
  ],
  'resume-schema': [
    'modules/resume/contracts/schema/normalize',
    'modules/resume/contracts/schema/persisted',
    'modules/resume/contracts/schema/visibility',
    'modules/resume/contracts/schema/form',
    'modules/resume/contracts/schema',
    'modules/resume/contracts/schema/variant/fields',
    'modules/resume/contracts/schema/variant',
    'modules/resume/contracts/schema/entry-id',
    'modules/resume/domain/fields',
  ],
  'resume-file': [
    'modules/import/adapters/extract/docx-xml',
    'modules/import/adapters/pdf-text',
    'modules/import/domain/types',
    'lib/media/pdf-document',
    'modules/experience/adapters/files/extract',
  ],
  'template-identity': ['modules/template/domain/identity'],
}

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
