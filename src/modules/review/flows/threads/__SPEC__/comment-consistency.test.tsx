// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { createCommentSession } from '@/modules/review/adapters/comments-service'
import { ResumeCommentContext } from '../comment-actions-provider'
import { createResumeCommentStore } from '@/modules/review/ui/store/create-store'
import { useCommentActions } from '../hooks/use-comment-actions'
import {
  bootstrap,
  thread,
  share,
  selection,
  network,
  response,
  failure,
} from './fixtures'

vi.mock('@/lib/transport/supabase/client', async () => ({
  default: await import('@/modules/review/flows/threads/__SPEC__/client'),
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
          refreshThreads: async () => {},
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
        },
        12,
      )
    })

    state().setSelection(selection)

    let pending!: Promise<unknown>

    act(() => {
      pending = actions().createThread('仅在原版显示')
    })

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
      await pending
    })

    expect(fetch).toHaveBeenCalledTimes(phase === 'acknowledgement' ? 1 : 0)
    expect(state().scope?.id).toBe('other')

    expect(
      state()
        .threads()
        .map((item) => item.id),
    ).toEqual([])

    expect(state().pendingEntities).toEqual({})
    expect(state().lastEventSeq).toBe(8)
  },
)

test('没有根评论时拒绝回复，分享版本失效回滚修改并通知外层重新验证', async () => {
  const { state, actions, fetch, invalidateAccess } = setup()

  const original = state()
    .threads()
    .find((t) => t.id === 'thread')!

  await act(() =>
    actions().createReply({ ...original, comments: [] }, '孤立的回复'),
  )

  expect(actions().errorMessage).toBe('回复目标不存在')
  expect(fetch).not.toHaveBeenCalled()
  fetch.mockResolvedValueOnce(failure('stale_release'))
  await act(() => actions().resolveThread(original))
  expect(invalidateAccess).toHaveBeenCalledWith('stale_release')

  expect(
    state()
      .threads()
      .find((t) => t.id === 'thread')!,
  ).toEqual(original)

  expect(state().pendingEntities).toEqual({})
})

test('文档同步更新锚点和讨论顺序，完整快照按序号更新', () => {
  const state = createResumeCommentStore().getState
  const initial = bootstrap()
  const target = initial.threads[0]!

  initial.threads.push({
    ...target,
    id: 'project',
    anchor: { ...target.anchor, nodeKey: 'projects' },
  })

  state().replaceScope(initial)
  expect(state().threads()[0]?.id).toBe('thread')

  const changed = { ...target, anchorStatus: 'detached' as const }

  state().applyDocumentSync({
    versionId: 3,
    changes: [changed],
    documentRevision: 3,
    documentHash: 'changed',
    nodeOrder: ['projects', 'work'],
    eventSeq: 9,
  })

  expect(state().lastEventSeq).toBe(9)
  expect(state().threads()[0]?.id).toBe('project')

  expect(state().scope).toMatchObject({
    documentHash: 'changed',
    documentRevision: 3,
  })

  expect(
    state()
      .threads()
      .find((t) => t.id === 'thread')!.anchorStatus,
  ).toBe('detached')

  state().replaceScope({ ...bootstrap(), threads: [], eventSeq: 514 })
  state().replaceScope({ ...bootstrap(), eventSeq: 513 })

  expect(
    state()
      .threads()
      .map((item) => item.id),
  ).toEqual([])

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

vi.mock('@/modules/identity/store/account', () => ({
  accountIdentity: {
    getState: () => ({ userId: 'reader' }),
    subscribe: vi.fn(),
  },
}))
