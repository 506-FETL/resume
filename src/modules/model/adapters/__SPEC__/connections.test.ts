import { afterEach, expect, it, vi } from 'vitest'
import { workspaceQueryClient } from '@/lib/data/query-client'
import { createModelClient } from '../call'
import { connectionHeaders, connectionQuery } from '../connections'
import type { AiConnection } from '../../contracts/connections'

vi.mock('@/lib/transport/supabase/client', () => ({ default: {} }))

afterEach(() => {
  workspaceQueryClient.clear()
  vi.unstubAllGlobals()
})

function select(owner: string, revision: string | null) {
  const connection: AiConnection = {
    id: 'id',
    name: 'test',
    model: 'chat',
    fast_model: 'fast',
    base_url: 'https://model.invalid/v1',
    active: true,
    revision: revision ?? '',
  }

  workspaceQueryClient.setQueryData(
    connectionQuery(owner).queryKey,
    revision ? [connection] : [],
  )
}

it('同轮工具请求使用最初确认的连接，下一轮读取最新选择，切换账号停止发送', async () => {
  let owner = 'first'

  select(owner, 'one')
  select('second', null)

  const calls: (string | null)[] = []

  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      calls.push(new Headers(init.headers).get('x-ai-connection'))

      return new Response('')
    }),
  )

  const { createTurnRequest } = createModelClient({
    session: async () => ({ user: { id: owner }, access_token: 'test' }),
    refetchQuota: vi.fn(),
    applyReservation: vi.fn(),
  })

  const turn = createTurnRequest()

  await turn({})
  select(owner, 'two')
  await turn({})
  await createTurnRequest()({})
  expect(calls).toEqual(['one', 'one', 'two'])
  owner = 'second'
  await expect(turn({})).rejects.toThrow('账号已变更')
  expect(await connectionHeaders(owner)).toEqual({})
  expect(calls).toHaveLength(3)
})
