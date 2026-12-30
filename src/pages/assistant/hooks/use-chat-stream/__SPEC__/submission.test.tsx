// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workspaceQueryClient } from '@/lib/data/query-client'
import user, { type SupabaseUser } from '@/modules/identity/store'
import assistant from '@/modules/assistant/store'
import { readSourceCatalogPage } from '@/modules/experience/adapters/remote/source-catalog'
import { useSubmissionSources } from '../../composer/use-source-scope'
import { drainQueue as drain } from '../queue/drain'
import { useSendActions } from '../send/use-send-actions'
import type { AiUserReference } from '@/modules/assistant/contracts/types'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import QueryProvider from '@/lib/data/query-provider'

vi.mock('@/modules/experience/adapters/remote/source-catalog', () => ({
  readSourceCatalogPage: vi.fn(),
}))

vi.mock('@/modules/assistant/flows/run-sources', () => ({
  checkRewriteSources: vi.fn(),
}))

vi.mock('@/modules/experience/adapters/remote/api', () => ({}))

const { run, insert } = vi.hoisted(() => ({
  run: vi.fn(),
  insert: vi.fn(async (thread: string | null, row: { id: string }) => ({
    conversation: { id: thread ?? row.id, title: '对话' },
    message: { ...row, conversationId: thread ?? row.id, userId: 'owner' },
  })),
}))

vi.mock('@/modules/assistant/application/conversations-service', () => ({
  insertMessage: insert,
}))

vi.mock('../response/stream-response', () => ({ streamAssistantResponse: run }))
vi.mock('@/modules/assistant/flows/tools/register', () => ({}))

vi.mock('../../../components/message-bubble/text-part', () => ({
  TextPart: { preload: async () => {} },
}))

const page = vi.mocked(readSourceCatalogPage)

const source = {
  sourceId: 's',
  versionId: 'v',
  currentVersionId: 'v',
  name: '经历',
  updatedAt: '2026-12-01',
}

function setup(refs: AiUserReference[] = []) {
  return renderHook(
    () => {
      const scope = useSubmissionSources(refs, true)
      const { sendMessage } = useSendActions(drain)

      return { scope, sendMessage, drain }
    },
    { wrapper: QueryProvider },
  )
}

beforeEach(() => {
  user.getState().setCurrentUser({ id: 'owner' } as SupabaseUser)

  assistant.setState({
    initializing: false,
    loadingMessages: false,
    queuePaused: false,
  })
})

afterEach(() => {
  user.getState().setCurrentUser(null)
  assistant.setState(assistant.getInitialState(), true)
  workspaceQueryClient.clear()
  vi.clearAllMocks()
})

it('输入后允许直接发送，队列复用在途目录并带上完整的默认资料范围', async () => {
  const pending = deferred<Awaited<ReturnType<typeof readSourceCatalogPage>>>()

  page.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({
    sources: [{ ...source, sourceId: 's2' }],
    next: undefined,
  })

  page.mockResolvedValueOnce({ sources: [], next: undefined })

  const view = setup()

  expect(view.result.current.sendMessage('你好')).toBe(true)
  expect(assistant.getState().streaming).toBe(true)
  expect(run).not.toHaveBeenCalled()
  pending.resolve({ sources: [source], next: 's' })
  await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
  expect(page.mock.calls.filter(([, id]) => id === null)).toHaveLength(2)

  expect(run.mock.calls[0][1]).toMatchObject({
    trimmed: '你好',
    frozenSources: [source, { ...source, sourceId: 's2' }],
  })

  expect(assistant.getState().activeConversationId).toBe(
    insert.mock.calls[0][1].id,
  )
})

it('目录失败保留待发消息，恢复后再发送', async () => {
  const pending = deferred<Awaited<ReturnType<typeof readSourceCatalogPage>>>()

  page.mockReturnValueOnce(pending.promise)

  const view = setup()

  expect(view.result.current.sendMessage('重试')).toBe(true)
  pending.reject(Error('目录读取失败'))
  await waitFor(() => expect(assistant.getState().queuePaused).toBe(true))
  expect(assistant.getState().queuedMessages[0].text).toBe('重试')
  expect(run).not.toHaveBeenCalled()
  page.mockResolvedValueOnce({ sources: [source], next: undefined })
  assistant.setState({ queuePaused: false })
  await act(() => view.result.current.drain())
  expect(run).toHaveBeenCalledTimes(1)
})

it('首条消息断线或失败时仍能用原编号继续发送，不留空会话', async () => {
  page.mockResolvedValue({ sources: [], next: undefined })
  insert.mockRejectedValueOnce(Error('断线'))

  const view = setup()

  await waitFor(() => expect(view.result.current.scope.ready).toBe(true))
  view.result.current.sendMessage('继续')
  await waitFor(() => expect(assistant.getState().queuePaused).toBe(true))
  expect(assistant.getState().messages).toEqual([])
  expect(assistant.getState().activeConversationId).toBeNull()

  const id = insert.mock.calls[0][1].id

  assistant.setState({ queuePaused: false })
  await act(() => drain())
  expect(insert.mock.calls[1][1].id).toBe(id)
  expect(run).toHaveBeenCalledTimes(1)
})

it('明确选中的资料只查会话关系，不加载完整目录', async () => {
  assistant.setState({ activeConversationId: 'thread' })

  const refs: AiUserReference[] = [
    {
      type: 'reference',
      kind: 'experience',
      id: 's',
      versionId: 'v',
      label: '经历',
    },
  ]

  const view = setup(refs)

  await waitFor(() => expect(view.result.current.scope.ready).toBe(true))
  expect(view.result.current.sendMessage('用这份', refs)).toBe(true)
  await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
  expect(page).not.toHaveBeenCalled()

  expect(run.mock.calls[0][1]).toMatchObject({
    trimmed: '用这份',
    references: refs,
    frozenSources: [expect.objectContaining({ sourceId: 's', versionId: 'v' })],
  })
})
