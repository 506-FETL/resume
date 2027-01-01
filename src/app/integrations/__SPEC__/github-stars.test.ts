import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { getGithubStars } from '../github-stars'

beforeEach(() => {
  vi.stubEnv('VITE_SELF_HOST', 'false')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

test('读取公开星标数不附带站内凭据或页面来源', async () => {
  const read = vi.fn(async () => Response.json({ stargazers_count: 14 }))

  vi.stubGlobal('fetch', read)
  expect(await getGithubStars()).toBe(14)

  expect(read).toHaveBeenCalledExactlyOnceWith(
    'https://api.github.com/repos/506-fetl/resume',
    expect.objectContaining({
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    }),
  )
})

test('限流和错误计数不显示，零颗星也可显示', async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ stargazers_count: -1 }))
    .mockResolvedValueOnce(Response.json({ stargazers_count: 0 }))

  vi.stubGlobal('fetch', read)
  await expect(getGithubStars()).rejects.toThrow()
  await expect(getGithubStars()).rejects.toThrow()
  expect(await getGithubStars()).toBe(0)
  expect(read).toHaveBeenCalledTimes(3)
})

test('自托管页面不会向 GitHub 发请求', async () => {
  vi.stubEnv('VITE_SELF_HOST', 'true')
  vi.stubGlobal('fetch', vi.fn())
  expect(await getGithubStars()).toBeUndefined()
  expect(fetch).not.toHaveBeenCalled()
})
