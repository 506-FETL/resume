import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../src/', import.meta.url))
const pages = join(root, 'pages')

function resolveSource(file, specifier) {
  const [name] = specifier.split(/[?#]/u)

  if (name.startsWith('@/')) return join(root, name.slice(2))
  if (name.startsWith('/src/')) return join(root, name.slice(5))
  if (name.startsWith('.')) return resolve(dirname(file), name)
}

// 页面目录的第一层是业务归属。动态加载和类型引用也服从同样的边界。
export const pageBoundaries = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      reverseDependency:
        '业务模块不能反向依赖 {{target}}。请使用所在业务域的公开能力，或在应用入口完成装配。',
      eagerPage: '入口应按需加载页面 {{target}}，请使用动态导入。',
      privatePage:
        '不能从这里引用 {{target}}。把共享业务移到 modules 或 flows，把页面加载放到 routes。',
    },
  },
  create(context) {
    const file = context.filename
    const [layer, page] = relative(root, file).split(sep)

    const entry =
      layer === 'routes' || layer === 'App.tsx' || layer === 'main.tsx'

    function check(node, lazy = false) {
      if (!node || (entry && lazy)) return
      if (node.type === 'ArrayExpression') {
        node.elements.forEach((element) => check(element, lazy))

        return
      }

      const source =
        node.type === 'TemplateLiteral'
          ? node.quasis[0].value.cooked
          : node.value

      if (typeof source !== 'string') return

      const target = resolveSource(file, source)

      if (!target) return

      const [targetLayer] = relative(root, target).split(sep)

      if (
        layer === 'modules' &&
        (targetLayer === 'app' || targetLayer === 'store')
      ) {
        context.report({
          node,
          messageId: 'reverseDependency',
          data: { target: source },
        })

        return
      }

      if (target !== pages && !target.startsWith(pages + sep)) return
      if (
        layer === 'pages' &&
        page &&
        page === relative(pages, target).split(sep)[0]
      )
        return

      context.report({
        node,
        messageId: entry ? 'eagerPage' : 'privatePage',
        data: { target: source },
      })
    }

    return {
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source, true),
      TSImportType: (node) => check(node.source ?? node.argument),
      TSExternalModuleReference: (node) => check(node.expression),
      CallExpression(node) {
        const { callee } = node

        if (callee.type === 'Identifier' && callee.name === 'require') {
          check(node.arguments[0])
        } else if (
          callee.type === 'MemberExpression' &&
          callee.object.type === 'MetaProperty' &&
          callee.property.name === 'glob'
        ) {
          // 无选项的 Vite glob 只生成懒加载入口，更新日志用它读取文件名。
          check(node.arguments[0], node.arguments.length === 1)
        }
      },
    }
  },
}
