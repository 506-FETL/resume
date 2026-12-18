import { initializeWasm } from '@automerge/automerge/slim'
import wasmUrl from '@automerge/automerge/automerge.wasm?url'

export * from '@automerge/automerge/slim'

async function binary() {
  // 线上直接请求 WASM 可协商 Brotli 压缩，也能让浏览器流式编译。
  if (
    import.meta.env.HOST_COMPRESSES_WASM ||
    typeof DecompressionStream === 'undefined'
  )
    return wasmUrl

  try {
    const response = await fetch(wasmUrl + '.gz.bin')

    if (response.ok && response.body) {
      const stream = response.body.pipeThrough(new DecompressionStream('gzip'))

      return new Uint8Array(await new Response(stream).arrayBuffer())
    }
  } catch {
    // 不支持流式解压或静态托管缺少压缩副本时，使用包内同版原件。
  }

  return wasmUrl
}

await initializeWasm(await binary())
