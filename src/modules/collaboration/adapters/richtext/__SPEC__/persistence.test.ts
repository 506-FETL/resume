import { randomBytes } from 'node:crypto'
import { test, vi, expect } from 'vitest'
import { applyUpdate, Doc, encodeStateAsUpdate } from 'yjs'
import {
  loadPersistedYjsState,
  savePersistedYjsState,
  packYjsState,
  unpackYjsState,
} from '../persistence'

const send = vi.hoisted(() => vi.fn<typeof fetch>())

vi.mock('@/lib/transport/supabase/options', () => ({
  hasAuthorizationCode: false,
  openingTransport: send,
}))

test('压缩真实 Yjs 更新，兼容未压缩快照且拒绝损坏的压缩流', async () => {
  const doc = new Doc()

  doc.getText('field').insert(0, '这段文本需要压缩。'.repeat(90000))

  const original = encodeStateAsUpdate(doc)
  const packed = await packYjsState(original)

  expect(packed.byteLength).toBeLessThan(original.byteLength / 2)

  const copy = new Doc()

  applyUpdate(copy, await unpackYjsState(packed))
  expect(copy.getText('field').toString()).toBe(doc.getText('field').toString())
  expect(await unpackYjsState(original)).toBe(original)
  await expect(unpackYjsState(packed.slice(0, -4))).rejects.toThrow()
  doc.destroy()
  copy.destroy()
})

test('通过实际 SDK 传递修订号和 keepalive，内部标记不泄露给 PostgREST，大请求不占用关页配额', async () => {
  send.mockResolvedValueOnce(Response.json('next'))

  expect(
    await savePersistedYjsState('cv', new Uint8Array([0, 0]), {}, 'base', true),
  ).toBe('next')

  const [url, init] = send.mock.calls[0]

  expect(String(url)).toContain('/rpc/save_resume_yjs_state')

  expect(JSON.parse(String(init?.body))).toMatchObject({
    p_resume_id: 'cv',
    p_expected_revision: 'base',
  })

  expect(init?.keepalive).toBe(true)
  expect(new Headers(init?.headers).has('x-resume-keepalive')).toBe(false)
  send.mockResolvedValueOnce(Response.json('done'))

  await savePersistedYjsState(
    'cv',
    new Uint8Array(randomBytes(80_000)),
    {},
    'next',
    true,
  )

  expect(send.mock.calls.at(-1)?.[1]?.keepalive).not.toBe(true)
})

test('读取异常与并发冲突都不能被当作空快照或保存成功', async () => {
  send.mockResolvedValueOnce(
    Response.json({ revision: 'bad', field_hashes: { x: 0 }, state: null }),
  )

  await expect(loadPersistedYjsState('cv')).rejects.toThrow('读取失败')

  send.mockResolvedValueOnce(
    Response.json({ code: '40001', message: 'conflict' }, { status: 409 }),
  )

  await expect(
    savePersistedYjsState('cv', new Uint8Array([0, 0]), {}, 'old'),
  ).rejects.toThrow('已更新')
})

test('真实 SDK 断网和网关错误后重试读取，权限错误与关页保存直接失败', async () => {
  vi.useFakeTimers()

  try {
    send
      .mockClear()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(
        Response.json({
          revision: 'empty-token',
          field_hashes: {},
          state: null,
        }),
      )

    const pending = expect(loadPersistedYjsState('cv')).resolves.toMatchObject({
      revision: 'empty-token',
      state: null,
    })

    await vi.advanceTimersByTimeAsync(3000)
    await pending
    expect(send).toHaveBeenCalledTimes(3)

    send.mockResolvedValueOnce(
      Response.json({ code: '42501' }, { status: 403 }),
    )

    await expect(loadPersistedYjsState('cv')).rejects.toThrow('读取失败')
    send.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await expect(
      savePersistedYjsState(
        'cv',
        new Uint8Array([0, 0]),
        {},
        'empty-token',
        true,
      ),
    ).rejects.toThrow('保存失败')

    expect(send).toHaveBeenCalledTimes(5)
  } finally {
    vi.useRealTimers()
  }
})
