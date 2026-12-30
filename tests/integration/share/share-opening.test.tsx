// @vitest-environment jsdom
import { StrictMode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { prepareShareView } from '@/routes/share/view'
import { describeRoute } from '@/routes/policy'
import { useShareView } from '@/pages/share/view/hooks/use-share-view'
import { fetchSharedResume } from '@/modules/share/adapters/view-service'

function open(path = '/share/view/public-test', callback = false) {
  prepareShareView(describeRoute(path, '', callback))
}

afterEach(() => {
  window.dispatchEvent(new Event('pagehide'))
  vi.unstubAllGlobals()
})

test('只在直达有效分享地址时准备匿名读取', () => {
  const fetch = vi.fn()

  vi.stubGlobal('fetch', fetch)
  open('/share/view')
  open('/share/view/invalid/extra')
  open('/share/view/broken%2Flink')
  open('/share/view/private', true)
  open('/share')
  open('/')
  expect(fetch).not.toHaveBeenCalled()
})

test('分包等待期间提前读取，挂载只接续一次，提交密码使用新请求', async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementation(async () => Response.json({ needPassword: true }))

  vi.stubGlobal('fetch', fetch)

  const prepare = vi.fn()

  open()
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(prepare).not.toHaveBeenCalled()

  const hook = renderHook(() => useShareView('public-test', prepare), {
    wrapper: StrictMode,
  })

  await waitFor(() => expect(hook.result.current.state.phase).toBe('password'))
  expect(prepare).not.toHaveBeenCalled()
  expect(fetch).toHaveBeenCalledTimes(1)

  await act(async () => {
    await hook.result.current.load('test')
  })

  expect(prepare).not.toHaveBeenCalled()

  expect(
    fetch.mock.calls.map(([, init]) => JSON.parse(String(init?.body))),
  ).toEqual([
    { token: 'public-test' },
    { token: 'public-test', password: 'test' },
  ])
})

test('管理页刷新不消费首次读取，换链接和离开页面取消在途请求', async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockImplementation(async () => Response.json({ needPassword: true }))

  vi.stubGlobal('fetch', fetch)

  const prepare = vi.fn()

  open()

  const signal = fetch.mock.calls[0][1]!.signal!

  await fetchSharedResume('public-test', undefined, { refresh: true })
  expect(signal.aborted).toBe(false)

  const hook = renderHook(() => useShareView('next', prepare))

  await waitFor(() => expect(hook.result.current.state.phase).toBe('password'))
  expect(signal.aborted).toBe(true)
  expect(fetch).toHaveBeenCalledTimes(3)
  hook.unmount()
  open()
  window.dispatchEvent(new Event('pagehide'))
  expect(fetch.mock.calls[3][1]!.signal?.aborted).toBe(true)
})

test('预读错误保留到挂载，手动重试才再次发起读取', async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockRejectedValueOnce(new Error('network'))
    .mockResolvedValueOnce(Response.json({ needPassword: true }))

  vi.stubGlobal('fetch', fetch)

  const prepare = vi.fn()

  open()

  const hook = renderHook(() => useShareView('public-test', prepare))

  await waitFor(() => expect(hook.result.current.state.phase).toBe('error'))
  expect(fetch).toHaveBeenCalledTimes(1)

  await act(async () => {
    await hook.result.current.load()
  })

  expect(hook.result.current.state.phase).toBe('password')
  expect(fetch).toHaveBeenCalledTimes(2)
})

test('挂载接管仍在等待的读取，离开后不沿用旧的访问状态', async () => {
  let finish!: (response: Response) => void

  const slow = new Promise<Response>((resolve) => {
    finish = resolve
  })

  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockReturnValueOnce(slow)
    .mockResolvedValueOnce(
      Response.json({ error: 'unavailable' }, { status: 404 }),
    )

  vi.stubGlobal('fetch', fetch)

  const prepare = vi.fn()

  open()

  const hook = renderHook(() => useShareView('public-test', prepare), {
    wrapper: StrictMode,
  })

  await act(async () => {
    await Promise.resolve()
  })

  expect(fetch).toHaveBeenCalledTimes(1)
  expect(hook.result.current.state.phase).toBe('loading')
  hook.unmount()
  expect(fetch.mock.calls[0][1]!.signal?.aborted).toBe(true)
  finish(Response.json({ needPassword: true }))

  const second = renderHook(() => useShareView('public-test', prepare))

  await waitFor(() =>
    expect(second.result.current.state.phase).toBe('unavailable'),
  )

  expect(fetch).toHaveBeenCalledTimes(2)
  expect(prepare).not.toHaveBeenCalled()
})
