import { expect, test, vi } from 'vitest'
import {
  ImportError,
  readBoundedJson,
} from '../../../supabase/functions/shared/http/bounded-json'

const json = new TextEncoder().encode('{"name":"简历"}')

function stream(...chunks: Uint8Array[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
  })
}

test('读取分片 JSON 时按字节限制大小，允许汉字跨分片及刚好达到上限', async () => {
  const signal = new AbortController().signal
  const body = stream(json.slice(0, 10), json.slice(10))

  await expect(readBoundedJson(body, json.length, signal)).resolves.toEqual({
    name: '简历',
  })

  expect(body.locked).toBe(false)

  await expect(
    readBoundedJson(stream(json), json.length - 1, signal),
  ).rejects.toMatchObject({ code: 'too_large' })
})

test('缺失请求体、格式错误和非法 UTF-8 返回同一种请求错误', async () => {
  for (const body of [
    null,
    stream(json.slice(0, 5)),
    stream(Uint8Array.of(34, 255, 34)),
  ]) {
    const failure = await readBoundedJson(
      body,
      100,
      new AbortController().signal,
    ).catch((error: unknown) => error)

    expect(failure).toBeInstanceOf(ImportError)
    expect(failure).toMatchObject({ code: 'invalid_request' })
  }
})

test('等待读取时取消请求，释放流锁并保留取消原因', async () => {
  const cancel = vi.fn()
  const body = new ReadableStream<Uint8Array>({ cancel })
  const controller = new AbortController()
  const pending = readBoundedJson(body, 1024, controller.signal)
  const reason = new Error('timeout')

  controller.abort(reason)
  await expect(pending).rejects.toBe(reason)
  expect(cancel).toHaveBeenCalledTimes(1)
  expect(body.locked).toBe(false)
})
