import { expect, test, vi } from 'vitest'
import { workspaceStart } from '../handler'

const site = 'https://app.invalid'
const owner = '00000000-0000-4000-8000-000000000001'

const config = {
  VITE_SUPABASE_URL: 'https://p0.invalid',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
}

const token = { refresh_token: 'old' }

const auth = {
  access_token: 'valid',
  refresh_token: 'new',
  user: { id: owner },
  expires_in: 3600,
}

const cards = [{ resume_id: owner, display_name: '摘要' }]

const list = () =>
  Response.json(cards, { status: 206, headers: { 'content-range': '0-0/1' } })

function call(
  send: typeof fetch,
  body: unknown = token,
  headers: Record<string, string> = {},
) {
  return workspaceStart(
    new Request(site + '/api/workspace-start', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'sec-fetch-site': 'same-origin',
        'x-workspace-start': '1',
        ...headers,
      },
      body: JSON.stringify(body),
    }),
    config,
    send,
  )
}

test('续期后优先返回 SDK 会话，列表滞后时仍只读当前账号的两行摘要', async () => {
  let release!: (value: Response) => void

  const pending = new Promise<Response>((done) => {
    release = done
  })

  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(auth))
    .mockReturnValueOnce(pending)

  const result = await call(send, token, { 'x-workspace-preview': '1' })

  expect(result.headers.get('cache-control')).toContain('no-store')
  expect(result.headers.has('access-control-allow-origin')).toBe(false)

  const reader = result.body!.getReader()
  const decoder = new TextDecoder()
  const first = decoder.decode((await reader.read()).value)

  expect(JSON.parse(first)).toEqual(auth)
  expect(first.endsWith('\n')).toBe(true)
  release(list())

  expect(JSON.parse(decoder.decode((await reader.read()).value))).toEqual({
    data: cards,
    count: 1,
  })

  expect(send).toHaveBeenCalledTimes(2)

  const [refresh, query] = send.mock.calls

  expect(String(refresh[0])).toBe(
    'https://p0.invalid/auth/v1/token?grant_type=refresh_token',
  )

  expect(JSON.parse(String(refresh[1]?.body))).toEqual(token)

  const url = new URL(String(query[0]))

  expect(url.pathname).toBe('/rest/v1/dashboard_resume_cards')
  expect(url.searchParams.get('user_id')).toBe('eq.' + owner)
  expect(url.searchParams.get('limit')).toBe('2')

  expect(url.searchParams.get('order')).toBe(
    'updated_at.desc,created_at.desc,id.desc',
  )

  expect(url.searchParams.get('select')).toBe(
    'resume_id,created_at,updated_at,type,display_name,parent_resume_id,template_binding',
  )

  const headers = new Headers(query[1]?.headers)

  expect(headers.get('authorization')).toBe('Bearer valid')
  expect(headers.get('prefer')).toBe('count=exact')
  expect(headers.get('apikey')).toBe(config.VITE_SUPABASE_PUBLISHABLE_KEY)
  expect(headers.has('cookie')).toBe(false)
  expect(query[1]?.redirect).toBe('error')
})

test('续期附带的移动端摘要不含模板，保留真实零计数', async () => {
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(auth))
    .mockResolvedValueOnce(
      Response.json([], { headers: { 'content-range': '*/0' } }),
    )

  const r = await call(send)

  const lines = (await r.text())
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))

  expect(lines).toEqual([auth, { data: [], count: 0 }])

  expect(
    new URL(String(send.mock.calls[1][0])).searchParams.get('select'),
  ).toBe('resume_id,created_at,updated_at,type,display_name,parent_resume_id')

  expect(send).toHaveBeenCalledTimes(2)
})

test('只接受同域续期，拒绝单独代理列表、跨站请求与任意目标', async () => {
  const send = vi.fn<typeof fetch>()

  for (const r of [
    await call(send, token, { 'sec-fetch-site': 'cross-site' }),
    await call(send, token, { 'x-workspace-start': '' }),
    await call(send, { owner }),
    await call(send, { owner }, { authorization: 'Bearer current' }),
    await call(send, token, { authorization: 'Bearer current' }),
    await call(send, { ...token, owner }),
    await call(send, { ...token, url: 'https://other.invalid' }),
    await call(send, { owner: 'other' }, { authorization: 'Bearer current' }),
  ])
    expect(r.ok).toBe(false)
  expect(send).not.toHaveBeenCalled()
})

test('认证拒绝原样交回 SDK，认证失败不查询列表', async () => {
  const body = { code: 'refresh_token_not_found', message: 'expired' }

  const send = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json(body, {
      status: 400,
      headers: { 'x-supabase-api-version': '2024-01-01' },
    }),
  )

  const r = await call(send)

  expect(r.status).toBe(400)
  expect(r.headers.get('x-supabase-api-version')).toBe('2024-01-01')
  expect(r.headers.get('x-workspace-start')).toBe('auth')
  expect(await r.json()).toEqual(body)
  expect(send).toHaveBeenCalledOnce()
})

test('摘要缺失总数或查询失败都不覆盖会话', async () => {
  for (const error of [
    Response.json([]),
    new Response(null, { status: 503 }),
    Response.json({}),
  ]) {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(auth))
      .mockResolvedValueOnce(error)

    const r = await call(send)

    expect(
      (await r.text())
        .trim()
        .split('\n')
        .map((v) => JSON.parse(v)),
    ).toEqual([auth, null])
  }
})

test.each([401, 429, 500])(
  '网关异常或限流 %d 不能导致 SDK 删除会话',
  async (status) => {
    const send = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ message: 'gateway' }, { status }))

    const result = await call(send)

    expect(result.status).toBe(503)
    expect(result.headers.has('x-workspace-start')).toBe(false)
    expect(send).toHaveBeenCalledOnce()
  },
)
