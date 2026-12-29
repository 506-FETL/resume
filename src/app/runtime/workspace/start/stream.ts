export async function* messages(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  try {
    while (true) {
      const chunk = await reader.read()

      if (chunk.done) return

      buffer += decoder.decode(chunk.value, { stream: true })

      let split

      while ((split = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, split)

        buffer = buffer.slice(split + 1)
        yield JSON.parse(line)
      }
    }
  } finally {
    reader.releaseLock()
  }
}

export function asList(result: unknown) {
  if (!result || typeof result !== 'object') return

  const { count, data } = result as { count: number; data: unknown[] }

  if (
    !Number.isSafeInteger(count) ||
    count < 0 ||
    !Array.isArray(data) ||
    data.length !== Math.min(count, 2)
  )
    return

  const range = data.length ? '0-' + (data.length - 1) : '*'

  return Response.json(data, {
    status: count > data.length ? 206 : 200,
    headers: { 'content-range': range + '/' + count },
  })
}
