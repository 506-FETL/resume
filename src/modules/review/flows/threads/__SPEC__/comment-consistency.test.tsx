// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { createCommentSession } from '@/modules/review/adapters/comments-service'
import { ResumeCommentContext } from '../comment-context'
import { createResumeCommentStore } from '@/modules/review/ui/store/create-store'
import { useCommentActions } from '../hooks/use-comment-actions'
import { countsAfterThreadRemoval } from '../hooks/use-comment-actions/helpers'
import {
  bootstrap,
  date,
  counts,
  thread,
  share,
  selection,
  network,
  response,
  failure,
} from './fixtures'

vi.mock('@/lib/transport/supabase/client', () => ({
  default: {
    auth: {
      onAuthStateChange: vi.fn(),
      getSession: async () => ({
        data: { session: { user: { id: 'reader' }, access_token: 'session' } },
      }),
    },
  },
}))

vi.mock('@/modules/identity/store', () => ({
  default: { getState: () => ({ currentUser: null }) },
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function setup() {
  const store = createResumeCommentStore()
  const state = store.getState

  state().replaceScope(bootstrap())

  const session = createCommentSession(share)
  const prepareActor = vi.fn(session.prepareActor)
  const invalidateAccess = vi.fn()
  const beforeWrite = vi.fn(async () => {})

  const { result } = renderHook(useCommentActions, {
    wrapper: ({ children }) => (
      <ResumeCommentContext
        value={{
          store,
          client: session.client,
          prepareActor,
          invalidateAccess,
          beforeWrite,
        }}
      >
        {children}
      </ResumeCommentContext>
    ),
  })

  function switchVersion() {
    state().beginScopeSwitch()

    const next = bootstrap()

    next.scope.id = 'other'
    next.threads = []
    state().replaceScope(next)
  }

  return {
    ...network(),
    prepareActor,
    state,
    invalidateAccess,
    beforeWrite,
    switchVersion,
    actions: () => result.current,
  }
}

test.each(['beforeWrite', 'identity', 'acknowledgement'])(
  '切换评论来源时丢弃旧操作，等待阶段为 %s',
  async (phase) => {
    const { state, prepareActor, fetch, switchVersion, actions, beforeWrite } =
      setup()

    let release!: () => void

    const waiting = new Promise<void>((done) => {
      release = done
    })

    if (phase === 'beforeWrite') beforeWrite.mockReturnValueOnce(waiting)
    if (phase === 'identity') prepareActor.mockReturnValueOnce(waiting)

    fetch.mockImplementationOnce(async () => {
      await waiting

      return response(
        {
          thread,
          counts,
          event: { thread_id: 'thread', type: 'thread_created', event_seq: 12 },
        },
        12,
      )
    })

    state().setSelection(selection)

    const pending = await act(() => actions().createThread('仅在原版显示'))

    expect(pending).not.toBeNull()

    await waitFor(() =>
      expect(
        phase === 'beforeWrite'
          ? beforeWrite
          : phase === 'identity'
            ? prepareActor
            : fetch,
      ).toHaveBeenCalledOnce(),
    )

    act(() => switchVersion())

    await act(async () => {
      release()
      await waiting
    })

    expect(fetch).toHaveBeenCalledTimes(phase === 'acknowledgement' ? 1 : 0)
    expect(state().scope?.id).toBe('other')
    expect(state().orderedThreadIds).toEqual([])
    expect(state().pendingCreationsByRequestId).toEqual({})
    expect(state().lastEventSeq).toBe(8)
  },
)

test('没有根评论时拒绝回复，分享版本失效回滚修改并通知外层重新验证', async () => {
  const { state, actions, fetch, invalidateAccess } = setup()
  const original = state().threadsById.thread

  await act(() =>
    actions().createReply({ ...original, comments: [] }, '孤立的回复'),
  )

  expect(actions().errorMessage).toBe('回复目标不存在')
  expect(fetch).not.toHaveBeenCalled()
  fetch.mockResolvedValueOnce(failure('stale_release'))
  await act(() => actions().resolveThread(original))
  expect(invalidateAccess).toHaveBeenCalledWith('stale_release')
  expect(state().threadsById.thread).toEqual(original)
  expect(state().pendingEntities).toEqual({})
})

test('文档同步更新版本、正文标识和锚点；实时事件去重、按序排列，仅保留最新五百条', () => {
  const state = createResumeCommentStore().getState

  state().replaceScope(bootstrap())

  const target = state().threadsById.thread
  const changed = { ...target, anchorStatus: 'detached' as const }

  const sync = {
    type: 'document_synced' as const,
    eventSeq: 9,
    threadId: null,
    createdAt: date,
  }

  state().applyDocumentSync({
    threads: [changed],
    documentRevision: 3,
    documentHash: 'changed',
    event: sync,
    eventSeq: 9,
    counts: { unresolved: 0, resolved: 0, detached: 1 },
  })

  for (const value of [state().scope, state().version])
    expect(value).toMatchObject({
      documentHash: 'changed',
      documentRevision: 3,
    })
  expect(state().threadsById.thread.anchorStatus).toBe('detached')
  expect(countsAfterThreadRemoval(changed, state().counts).detached).toBe(0)

  expect(
    countsAfterThreadRemoval({ ...target, resolvedAt: date }, counts).resolved,
  ).toBe(0)

  const events = Array.from({ length: 505 }, (_, index) => ({
    ...sync,
    eventSeq: index + 10,
  }))

  state().applyRealtimePatch({
    threads: [],
    events: [...events.reverse(), sync, events[0]],
    eventSeq: 514,
  })

  expect(state().events).toHaveLength(500)
  expect(state().events[0].eventSeq).toBe(15)
  expect(state().events.at(-1)?.eventSeq).toBe(514)

  state().applyRealtimePatch({
    threads: [],
    events: [events[1]],
    eventSeq: 513,
  })

  expect(state().lastEventSeq).toBe(514)
})

test('并发编辑失败按实体隔离，重试仅清除对应的错误和忙碌状态', () => {
  const state = createResumeCommentStore().getState

  state().beginPending('left')
  state().beginPending('right')
  state().failPending('left', '左侧失败')
  expect(state().pendingEntities).toEqual({ right: true })
  state().failPending('right', '右侧失败')
  state().beginPending('left')
  expect(state().mutationErrors).toEqual({ right: '右侧失败' })
  state().finishPending('left')
  expect(state().pendingEntities).toEqual({})
})
