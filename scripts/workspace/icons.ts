import path from 'node:path'
import type { Rollup } from 'vite'
import { workspaceSourceChunk } from './chunk-sources'

// 图标共享时随最早可见的入口下载，未归组的图标仍由 Rollup 处理。
function groupOf(id: string) {
  const src = id.split('/src/').at(-1)!

  if (src.startsWith('home/')) return 'ui-core'

  const group = workspaceSourceChunk(src)

  // 侧栏的用户头像和菜单选中标记同时用于登录和简历列表。
  // 由共同的工作台入口提供，展开菜单时无需再加载这两个页面的图标。
  if (
    /^app\/(?!layout\/workspace\/account\/account-menu\b)/.test(src) ||
    src === 'components/ui/sonner.tsx' ||
    group === 'workspace-ui' ||
    group === 'dropdown-menu'
  )
    return 'workspace-ui'

  if (/^(pages\/index\/|modules\/workspace\/dashboard\/)/.test(src))
    return 'dashboard-icons'
  if (src.startsWith('pages/resume/components/')) return 'resume-icons'
  if (/^(modules\/identity\/|pages\/(login|sign-up)\/)/.test(src))
    return 'auth-icons'
  if (src.startsWith('pages/resume/editor/')) return 'editor-icons'
}

const order = [
  'ui-core',
  'workspace-ui',
  'dashboard-icons',
  'resume-icons',
  'auth-icons',
  'editor-icons',
]

const cache = new WeakMap<Rollup.ModuleInfo, Map<string, string>>()

export function iconChunk(file: string, info: Rollup.GetModuleInfo) {
  const barrel = info(path.resolve(path.dirname(file), '../lucide-react.js'))

  if (!barrel) return

  let groups = cache.get(barrel)

  if (!groups) {
    groups = new Map()

    const modules = new Map<string, string>()

    // 读取 Lucide 自身的别名映射，兼容 Foo、FooIcon 及改名后的导出。
    for (const [source, names] of Object.entries(barrel.exportedBindings ?? {}))
      for (const name of names) modules.set(name, path.basename(source))

    for (const importer of barrel.importers) {
      const group = groupOf(importer)

      if (!group) continue

      for (const node of info(importer)?.ast?.body ?? []) {
        if (
          node.type !== 'ImportDeclaration' ||
          node.source.value !== 'lucide-react'
        )
          continue

        for (const binding of node.specifiers) {
          if (
            binding.type !== 'ImportSpecifier' ||
            binding.imported.type !== 'Identifier'
          )
            continue

          const icon = modules.get(binding.imported.name)

          if (!icon) continue

          const current = groups.get(icon)

          if (!current || order.indexOf(group) < order.indexOf(current))
            groups.set(icon, group)
        }
      }
    }

    cache.set(barrel, groups)
  }

  return groups.get(path.basename(file))
}
