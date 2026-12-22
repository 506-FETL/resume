import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import type { Plugin } from 'vite'

// 静态服务器未必压缩 WASM。保留原始文件，压缩副本沿用同一内容哈希。
export function compressAutomerge(): Plugin {
  const nativeCompression = Boolean(process.env.VERCEL_ENV)

  return {
    name: 'compress-automerge',
    apply: 'build',
    enforce: 'pre',
    config() {
      return {
        define: {
          'import.meta.env.HOST_COMPRESSES_WASM': nativeCompression,
        },
      }
    },
    resolveId(id) {
      if (id === '@automerge/automerge')
        return resolve(
          import.meta.dirname,
          '../../src/modules/resume/adapters/automerge/runtime.ts',
        )
    },
    generateBundle(_, bundle) {
      if (nativeCompression) return

      for (const entry of Object.values(bundle)) {
        if (
          entry.type !== 'asset' ||
          !entry.fileName.match(/\/automerge-[^/]+\.wasm$/)
        )
          continue

        this.emitFile({
          type: 'asset',
          fileName: entry.fileName + '.gz.bin',
          source: gzipSync(entry.source, { level: 9 }),
        })
      }
    },
  }
}
