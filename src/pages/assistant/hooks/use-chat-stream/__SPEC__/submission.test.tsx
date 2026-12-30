// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { workspaceQueryClient } from '@/lib/data/query-client'
import user, { type SupabaseUser } from '@/modules/identity/store'
import assistant from '@/modules/assistant/store'
import { readSourceCatalogPage } from '@/modules/experience/adapters/remote/source-catalog'
import { getExperienceRelations } from '@/modules/experience/adapters/remote/api'
import { useSubmissionSources } from '../../composer/use-source-scope'
import { useQueueDrain } from '../queue/use-queue-drain'
import { useSendActions } from '../send/use-send-actions'
import { assistantRunner } from '@/modules/assistant/flows/tools/assistant-run'
import type { AiUserReference } from '@/modules/assistant/contracts/types'
import { deferred } from '../../../../../../tests/support/vitest/deferred'
import QueryProvider from '@/lib/data/query-provider'

vi.mock('@/modules/experience/adapters/remote/source-catalog', () => ({
  readSourceCatalogPage: vi.fn(),
}))

vi.mock('@/modules/experience/adapters/remote/api', () => ({
  getExperienceRelations: vi.fn(),
}))

vi.mock('@/modules/assistant/flows/reply', () => ({}))
vi.mock('../../../runtime/message-persistence', () => ({}))

const page = vi.mocked(readSourceCatalogPage)

const source = {
  sourceId: 's',
  versionId: 'v',
  currentVersionId: 'v',
  name: '经历',
  updatedAt: '2026-12-01',
}

const run = vi.fn().mockResolvedValue('complete')

function setup(refs: AiUserReference[] = []) {
  return renderHook(
    () => {
      const scope = useSubmissionSources(refs, true)
      const drain = useQueueDrain(run)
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

  const view = setup()

  expect(view.result.current.sendMessage('你好')).toBe(true)
  expect(assistant.getState().queuedMessages[0].text).toBe('你好')
  expect(run).not.toHaveBeenCalled()
  pending.resolve({ sources: [source], next: 's' })
  await act(() => assistantRunner.settled())
  expect(page).toHaveBeenCalledTimes(2)

  expect(run).toHaveBeenCalledWith(
    '你好',
    [],
    undefined,
    expect.objectContaining({
      sources: [source, { ...source, sourceId: 's2' }],
    }),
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

it('读取目录期间开始补页，保留队首并在补页结束后发送一次', async () => {
  const pending = deferred<Awaited<ReturnType<typeof readSourceCatalogPage>>>()

  assistant.setState({ activeConversationId: 'thread' })

  page
    .mockResolvedValueOnce({ sources: [], next: undefined })
    .mockReturnValueOnce(pending.promise)

  const view = setup()

  expect(view.result.current.sendMessage('保留这条消息')).toBe(true)

  await act(async () => {
    assistant.getState().setLoadingOlder(true)
    pending.resolve({ sources: [source], next: undefined })
  })

  await waitFor(() => expect(view.result.current.scope.ready).toBe(true))
  expect(run).not.toHaveBeenCalled()
  expect(assistant.getState().queuedMessages[0].text).toBe('保留这条消息')
  act(() => assistant.getState().setLoadingOlder(false))
  await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
  expect(assistant.getState().queuedMessages).toEqual([])
  expect(assistant.getState().queuePaused).toBe(false)
})

it('旧会话的目录失败不暂停新会话', async () => {
  const pending = deferred<Awaited<ReturnType<typeof readSourceCatalogPage>>>()

  assistant.setState({ activeConversationId: 'A' })

  page
    .mockResolvedValueOnce({ sources: [], next: undefined })
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce({ sources: [source], next: undefined })

  const view = setup()

  expect(view.result.current.sendMessage('旧会话')).toBe(true)

  await act(async () => {
    await Promise.resolve()
  })

  act(() => assistant.getState().setConversationView('B', []))
  expect(view.result.current.sendMessage('新会话')).toBe(true)
  pending.reject(Error('A 目录读取失败'))
  await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
  expect(run.mock.calls[0][0]).toBe('新会话')
  expect(assistant.getState().queuePaused).toBe(false)
})

it('明确选中的资料只查会话关系，不加载完整目录', async () => {
  assistant.setState({ activeConversationId: 'thread' })

  vi.mocked(getExperienceRelations).mockResolvedValueOnce([
    { ...source, versionId: 'prior' },
  ])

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
  await act(() => assistantRunner.settled())
  expect(page).not.toHaveBeenCalled()

  expect(run).toHaveBeenCalledWith(
    '用这份',
    refs,
    undefined,
    expect.objectContaining({
      sources: [
        expect.objectContaining({
          sourceId: 's',
          versionId: 'v',
          expectedRelationVersionId: 'prior',
        }),
      ],
    }),
  )
})
