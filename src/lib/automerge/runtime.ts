import { initializeWasm } from '@automerge/automerge/slim'
import wasmUrl from '@automerge/automerge/automerge.wasm?url'

export * from '@automerge/automerge/slim'

async function binary() {
  if (typeof DecompressionStream === 'undefined') return wasmUrl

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
