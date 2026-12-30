import { deflateRawSync } from 'node:zlib'
import { inflateSync } from 'fflate'
import type { Plugin } from 'vite'

const decoderId = 'virtual:shiki-grammar'

// 只替换 Shiki 发布包内的静态 JSON。语言依赖、延迟导入和初始化顺序沿用原模块。
export function compressGrammars(): Plugin {
  return {
    name: 'compress-shiki-grammars',
    apply: 'build',
    resolveId(id) {
      if (id === decoderId) return '\0' + id
    },
    load(id) {
      if (id === '\0' + decoderId)
        return `
        import {inflateSync,strFromU8} from 'fflate'
        export function decodeGrammar(encoded) {
          const bytes=Uint8Array.from(atob(encoded),char=>char.charCodeAt(0))
          return JSON.parse(strFromU8(inflateSync(bytes)))
        }`
    },
    transform(code, id) {
      if (!id.includes('/@shikijs/langs/dist/') || code.length < 4096) return

      const result = code.replace(
        /JSON\.parse\(("(?:[^"\\]|\\.)*")\)/g,
        (_, literal) => {
          const source = JSON.parse(literal)
          const compressed = deflateRawSync(source, { level: 9 })

          if (new TextDecoder().decode(inflateSync(compressed)) !== source)
            throw new Error('代码高亮语法压缩校验失败')

          return "decodeGrammar('" + compressed.toString('base64') + "')"
        },
      )

      if (result === code) return

      return "import {decodeGrammar} from '" + decoderId + "'\n" + result
    },
  }
}
