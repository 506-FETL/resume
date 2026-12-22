export type ImportErrorCode =
  | 'unauthorized'
  | 'too_large'
  | 'rate_limited'
  | 'processing'
  | 'unavailable'
  | 'invalid_request'

export class ImportError extends Error {
  readonly code: ImportErrorCode

  constructor(code: ImportErrorCode) {
    super(code)
    this.name = 'ImportError'
    this.code = code
  }
}

export async function readBoundedJson(
  body: ReadableStream<Uint8Array> | null,
  maximumBytes: number,
  signal: AbortSignal,
): Promise<unknown> {
  if (!body) throw new ImportError('invalid_request')

  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  const abort = () => {
    reader.cancel().catch(() => undefined)
  }

  signal.addEventListener('abort', abort, { once: true })

  try {
    signal.throwIfAborted()

    while (true) {
      const { done, value } = await reader.read()

      signal.throwIfAborted()

      if (done) break

      total += value.byteLength

      if (total > maximumBytes) throw new ImportError('too_large')

      chunks.push(value)
    }

    const bytes = new Uint8Array(total)
    let offset = 0

    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.length
    }

    try {
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    } catch {
      throw new ImportError('invalid_request')
    }
  } finally {
    signal.removeEventListener('abort', abort)
    reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}
