// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createClient } from '@supabase/supabase-js'
import {
  dashboardFields,
  dashboardOrder,
} from '@/modules/workspace/contracts/dashboard-query'
import { createWorkspaceFetch } from '@/app/runtime/workspace/start/browser'
import useUserStore from '@/modules/identity/store'
import { notifyResumeReadChanged } from '@/modules/resume/application/read-events'

const origin = 'https://p0.invalid'
const owner = '00000000-0000-4000-8000-000000000001'

const user = {
  id: owner,
  aud: 'authenticated',
  app_metadata: {},
  user_metadata: {},
  created_at: '2026-01-01',
}

const session = {
  access_token: 'valid.access.token',
  refresh_token: 'next',
  expires_in: 3600,
  user,
  token_type: 'bearer',
}

const refresh = origin + '/auth/v1/token?grant_type=refresh_token'
const post = { method: 'POST', body: JSON.stringify({ refresh_token: 'old' }) }

const query =
  origin +
  '/rest/v1/dashboard_resume_cards?user_id=eq.' +
  owner +
  '&limit=2&select=' +
  dashboardFields +
  '&order=' +
  dashboardOrder

const get = {
  method: 'GET',
  headers: { authorization: 'Bearer valid.access.token' },
}

const cards = { data: [{ resume_id: owner, display_name: '标题' }], count: 1 }
const setUser = useUserStore.getState().setCurrentUser

const forWorkspace = () => createWorkspaceFetch(send, origin)

const send = vi.fn<typeof fetch>()

const stream = (payload: unknown = cards) =>
  new Response(
    JSON.stringify(session) + '\n' + JSON.stringify(payload) + '\n',
    { headers: { 'content-type': 'application/x-ndjson' } },
  )

beforeEach(() => {
  history.replaceState(null, '', '/workspace')
  localStorage.clear()
  useUserStore.setState(useUserStore.getInitialState())
  send.mockReset().mockImplementation(async () => Response.json([]))
})

afterEach(() => {
  setUser(null)
  history.replaceState(null, '', '/')
})

test('真实 SDK 只轮换一次，不把卡片写入会话或广播', async () => {
  send.mockResolvedValueOnce(stream())

  const key = 'sdk-test'

  localStorage.setItem(
    key,
    JSON.stringify({ ...session, expires_at: 1, refresh_token: 'old' }),
  )

  const seen: string[] = []

  const client = createClient(origin, 'sb_publishable_test', {
    global: { fetch: forWorkspace() },
    auth: { storageKey: key, detectSessionInUrl: false },
  })

  const {
    data: { subscription },
  } = client.auth.onAuthStateChange((_event, current) => {
    seen.push(JSON.stringify(current))
    setUser(current?.user ?? null)
  })

  try {
    const result = await client.auth.getSession()

    expect(result.data.session?.refresh_token).toBe('next')
    expect(localStorage.getItem(key)).not.toContain('标题')
    expect(seen.join()).not.toContain('标题')

    const { data, count } = await client
      .from('dashboard_resume_cards')
      .select(dashboardFields, { count: 'exact' })
      .eq('user_id', owner)
      .order('updated_at', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(2)

    expect({ data, count }).toEqual(cards)
    expect(send).toHaveBeenCalledOnce()
    expect(send.mock.calls[0][0]).toBe('/api/workspace-start')

    expect(send.mock.calls[0][1]).toMatchObject({
      body: post.body,
      credentials: 'omit',
      redirect: 'error',
    })
  } finally {
    subscription.unsubscribe()
    await client.auth.stopAutoRefresh()
  }
})

test('有效登录首屏与后续列表均由 SDK 直接读取', async () => {
  const request = forWorkspace()

  setUser(user)
  await request(query, get)
  await request(query, get)

  expect(send.mock.calls).toEqual([
    [query, get],
    [query, get],
  ])
})

test.each(['退出再登录', '换账号', '云端写入', '离开工作台', '列表失败'])(
  '%s后丢弃续期附带的摘要，回退直连',
  async (mode) => {
    send.mockResolvedValueOnce(stream(mode === '列表失败' ? null : cards))

    const request = forWorkspace()

    await request(refresh, post)
    setUser(user)

    if (mode === '退出再登录') {
      setUser(null)
      setUser(user)
    }
    if (mode === '换账号') setUser({ ...user, id: 'another' })
    if (mode === '云端写入') notifyResumeReadChanged(owner)
    if (mode === '离开工作台') history.replaceState(null, '', '/resume')

    expect(await (await request(query, get)).json()).toEqual([])

    expect(send.mock.calls.map((c) => c[0])).toEqual([
      '/api/workspace-start',
      query,
    ])
  },
)

test.each([404, 500, 200])(
  '代理故障 %s 不误登出，重试由 SDK 直连',
  async (status) => {
    send.mockResolvedValueOnce(new Response('<html/>', { status }))

    const request = forWorkspace()

    expect((await request(refresh, post)).status).toBe(503)
    expect(send).toHaveBeenCalledOnce()
    await request(refresh, post)
    expect(send.mock.calls[1][0]).toBe(refresh)
  },
)

test('真实认证拒绝保留原状态', async () => {
  send.mockResolvedValueOnce(
    Response.json(
      { code: 'invalid_grant' },
      { status: 400, headers: { 'x-workspace-start': 'auth' } },
    ),
  )

  const request = forWorkspace()

  expect((await request(refresh, post)).status).toBe(400)
  expect(send).toHaveBeenCalledOnce()
})

test('后续自动续期、其他 RPC 和登录请求直接走 SDK', async () => {
  const request = forWorkspace()

  setUser(user)

  for (const url of [
    refresh,
    origin + '/rest/v1/rpc/get_workspace_insights',
    origin + '/auth/v1/token?grant_type=password',
  ]) {
    await request(url, post)
    expect(send.mock.calls.at(-1)?.[0]).toBe(url)
  }
})

test('不同筛选条件丢弃续期附带的摘要，后续也不复用', async () => {
  send.mockResolvedValueOnce(stream())

  const request = forWorkspace()

  await request(refresh, post)
  setUser(user)

  const filtered = query + '&type=eq.simple'

  await request(filtered, get)
  await request(query, get)

  expect(send.mock.calls.map(([url]) => url)).toEqual([
    '/api/workspace-start',
    filtered,
    query,
  ])
})

test('续期首行分块到达，列表断流只回退一次列表', async () => {
  const bytes = new TextEncoder().encode(
    JSON.stringify({
      ...session,
      user: { ...user, user_metadata: { name: '示例' } },
    }) + '\n',
  )

  let finish!: () => void

  const source = new ReadableStream({
    start(c) {
      for (const byte of bytes) c.enqueue(Uint8Array.of(byte))
      finish = () => c.error(new Error('测试断流'))
    },
  })

  send.mockResolvedValueOnce(
    new Response(source, {
      headers: { 'content-type': 'application/x-ndjson' },
    }),
  )

  const request = forWorkspace()
  const response = await request(refresh, post)

  expect((await response.json()).user.user_metadata.name).toBe('示例')
  setUser(user)
  finish()
  await request(query, get)

  expect(send.mock.calls.map((c) => c[0])).toEqual([
    '/api/workspace-start',
    query,
  ])
})

test('列表在途切换账号，拒绝旧数据且不重发原账号请求', async () => {
  const encoder = new TextEncoder()
  let finish!: () => void

  const source = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(JSON.stringify(session) + '\n'))

      finish = () => {
        controller.enqueue(encoder.encode(JSON.stringify(cards) + '\n'))
        controller.close()
      }
    },
  })

  send.mockResolvedValueOnce(
    new Response(source, {
      headers: { 'content-type': 'application/x-ndjson' },
    }),
  )

  const request = forWorkspace()

  await request(refresh, post)
  setUser(user)

  const result = request(query, get)

  setUser({ ...user, id: 'another' })
  finish()
  await expect(result).rejects.toMatchObject({ name: 'AbortError' })
  expect(send).toHaveBeenCalledOnce()
})
