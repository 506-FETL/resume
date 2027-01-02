// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createCommentSession } from '@/modules/review/adapters/comments-service'
import { ResumeCommentContext } from '../comment-actions-provider'
import { CommentSurface } from '../components/panel/comment-surface'
import { createResumeCommentStore } from '@/modules/review/ui/store/create-store'
import {
  bootstrap,
  comment,
  date,
  id,
  network,
  owner,
  response,
  selection,
  thread,
  failure,
} from './fixtures'

vi.mock('@/lib/transport/supabase/client', async () => ({
  default: await import('@/modules/review/flows/threads/__SPEC__/client'),
}))

vi.mock('@/modules/identity/store', () => ({
  default: { getState: () => ({ currentUser: null }) },
}))

const media = vi.hoisted(() => ({ reduced: true }))

vi.mock('@/hooks/rendering/use-reduced-motion', () => ({
  useReducedMotion: () => media.reduced,
}))

let root: HTMLElement
const finish = vi.fn()

beforeEach(() => {
  media.reduced = true
  root = document.createElement('main')
  root.innerHTML =
    '<style>p{line-height:20px}</style><section data-resume-page-index="0"><article data-resume-page-viewport><p data-comment-node-key="work" data-comment-block-ordinal="0">开发系统</p></article><aside data-comment-overlay-root></aside></section>'

  document.body.append(root)

  for (const node of root.querySelectorAll('article,section'))
    vi.spyOn(node, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(0, 0, 400, 500),
    )

  Object.assign(Range.prototype, {
    getClientRects: () => [new DOMRect(20, 20, 40, 20)],
  })

  Object.assign(Element.prototype, {
    getAnimations: () => (media.reduced ? [] : [{ finish }]),
  })
})

afterEach(() => {
  cleanup()
  root.remove()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(Range.prototype, 'getClientRects')
  Reflect.deleteProperty(Element.prototype, 'getAnimations')
})

function setup(
  open?: boolean,
  prepare?: (data: ReturnType<typeof bootstrap>) => void,
) {
  const store = createResumeCommentStore()
  const { client, prepareActor } = createCommentSession(owner)
  const state = store.getState
  const initial = bootstrap()

  prepare?.(initial)
  state().replaceScope(initial)

  const onOpenChange = vi.fn()

  render(
    <ResumeCommentContext
      value={{ client, prepareActor, store, refreshThreads: async () => {} }}
    >
      <CommentSurface
        rootRef={{ current: root }}
        open={open}
        onOpenChange={onOpenChange}
      />
    </ResumeCommentContext>,
  )

  return { ...network(), state, onOpenChange }
}

async function click(name: string | RegExp) {
  fireEvent.click(await screen.findByRole('button', { name }))
}

test('划词命中已有讨论时直接进入详情，支持回复指定作者、编辑、解决和重开', async () => {
  const { state, fetch, body } = setup()

  fetch.mockResolvedValueOnce(response({ scopeLastReadEventSeq: 6 }, 6))
  act(() => state().setSelection(selection))
  fireEvent.click(screen.getByRole('button', { name: '评论' }))
  await click('回复 测试用户')
  expect(body()).toMatchObject({ op: 'mark_thread_read', threadId: 'thread' })
  expect(screen.getByPlaceholderText('回复 测试用户…')).toBeVisible()
  await click('取消')
  await click('编辑')

  const editing = screen.getByDisplayValue(comment.body)

  fireEvent.change(editing, { target: { value: '已更新' } })

  const revised = {
    ...thread,
    comments: [{ ...comment, body: '已更新', edited_at: date }],
  }

  fetch.mockResolvedValueOnce(response({ thread: revised }))
  await click('保存')
  await waitFor(() => expect(screen.getByText('已更新')).toBeVisible())
  expect(body(1)).toMatchObject({ op: 'edit_comment', body: '已更新' })

  fetch.mockResolvedValueOnce(
    response({ thread: { ...revised, resolved_at: date } }),
  )

  await click('解决')
  await screen.findByRole('button', { name: '重开' })
  expect(screen.queryByRole('textbox')).toBeNull()
  fetch.mockResolvedValueOnce(response({ thread: revised }))
  await click('重开')

  await waitFor(() =>
    expect(screen.getByPlaceholderText('回复…')).toBeVisible(),
  )

  await click('返回评论列表')
  expect(state().activeThreadId).toBeNull()
})

function addOverlappingThread(data: ReturnType<typeof bootstrap>) {
  const first = data.threads[0]

  data.threadReadStates.push({
    threadId: 'other',
    latestCommentEventSeq: 7,
    lastReadEventSeq: 0,
  })

  data.threads.push({
    ...first,
    id: 'other',
    comments: [
      {
        ...first.comments[0],
        id: 'other-comment',
        threadId: 'other',
        body: '另一条意见',
      },
    ],
  })
}

test('重叠高亮只绘制一次，点击后选择目标线程，关闭与删除都要求操作对应线程', async () => {
  const { state, fetch, body } = setup(undefined, addOverlappingThread)

  const hits = await screen.findAllByRole('button', { name: '查看此处评论' })

  expect(hits).toHaveLength(2)
  expect(root.querySelector('aside')?.children).toHaveLength(1)
  fireEvent.click(hits[0])

  const picker = screen.getByRole('dialog', { name: '选择评论线程' })

  expect(within(picker).getAllByRole('button')).toHaveLength(3)
  fetch.mockResolvedValueOnce(response({ scopeLastReadEventSeq: 1 }, 7))
  fireEvent.click(within(picker).getByRole('button', { name: /另一条意见/ }))
  await click('删除评论线程')
  await click('取消')
  expect(state().activeThreadId).toBe('other')
  expect(fetch).toHaveBeenCalledOnce()

  expect(body()).toMatchObject({
    op: 'mark_thread_read',
    threadId: 'other',
    eventSeq: 7,
  })

  expect(state().threadReadStateById.other.lastReadEventSeq).toBe(7)
  await click('删除评论线程')
  fetch.mockResolvedValueOnce(failure('not_found'))
  await click('确认删除')
  await waitFor(() => expect(state().activeThreadId).toBeNull())
  expect(body(1)).toMatchObject({ op: 'delete_thread', threadId: 'other' })
})

test('新评论键盘提交检查字数，失败保留草稿并沿用请求号重试', async () => {
  const { state, fetch, body } = setup()

  act(() =>
    state().setSelection({
      ...selection,
      anchor: { ...selection.anchor, nodeKey: 'projects' },
    }),
  )

  fireEvent.click(screen.getByRole('button', { name: '已选择 2 个字，评论' }))

  const field = await screen.findByPlaceholderText('写下你的评论…')

  fireEvent.change(field, { target: { value: '字'.repeat(2001) } })
  expect(field).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('button', { name: '发送' })).toBeDisabled()
  fireEvent.change(field, { target: { value: '  新的建议  ' } })
  fetch.mockResolvedValueOnce(failure('unexpected', '请再试一次'))
  fireEvent.keyDown(field, { ctrlKey: true, key: 'Enter' })

  expect(await screen.findByRole('alert')).toHaveTextContent('请再试一次')
  expect(field).toHaveValue('  新的建议  ')

  fetch.mockResolvedValueOnce(
    response({
      thread: {
        ...thread,
        id: 'saved',
        comments: [{ ...comment, id: 'saved-comment', body: '新的建议' }],
      },
      commentId: 'saved-comment',
    }),
  )

  await click('发送')
  await waitFor(() => expect(state().activeThreadId).toBe('saved'))
  expect(body().body).toBe('新的建议')
  expect(body(1).requestId).toBe(body().requestId)
  expect(screen.getByText('新的建议')).toBeInTheDocument()
})

test('列表可以标已读、隐藏高亮，失去锚点后可重新选区并取消', async () => {
  const { state, fetch } = setup(true, (data) => {
    data.threads[0].anchorStatus = 'detached'
    data.threads[0].anchor = {
      ...data.threads[0].anchor,
      nodeKey: 'work_experience/0/description',
    }
  })

  act(() => state().setContentNotice('内容变化'))
  await click('知道了')
  expect(state().contentNotice).toBeNull()
  await click('隐藏评论高亮')
  expect(state().highlightsHidden).toBe(true)
  fetch.mockResolvedValueOnce(response({}))
  await click('全部已读')
  await click(/已解决/)
  await screen.findByText('暂无已解决评论')
  await click(/失去锚点/)
  await click(/请补充背景/)
  await waitFor(() => expect(screen.getByText(/工作经历 · 描述/)).toBeVisible())
  await click('重新关联')
  expect(state().relinkThreadId).toBe('thread')
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(state().relinkThreadId).toBeNull()
})

test('深层回复从折叠入口进入，返回后仍显示父评论', async () => {
  const { fetch } = setup(true, (data) => {
    const root = data.threads[0].comments[0]

    for (let i = 1; i <= 4; i++)
      data.threads[0].comments.push({
        ...root,
        id: String(i),
        parentId: i === 1 ? id : String(i - 1),
        body: '回复' + i,
      })
  })

  fetch.mockResolvedValueOnce(response({}))
  await click(/请补充背景/)
  await click(/继续查看 2 条回复/)
  await waitFor(() => expect(screen.getByText('回复4')).toBeVisible())
  await click('返回上一级回复')
  await waitFor(() => expect(screen.getByText(comment.body)).toBeVisible())
})

test('未找到原评论时不写入，取消同时清除关联和选区', async () => {
  const { state, fetch } = setup()

  act(() => {
    state().beginRelink('gone')
    state().setSelection(selection)
  })

  fireEvent.click(screen.getByRole('button', { name: '关联到此处' }))
  expect(state().relinkError).toBe('待关联的评论已不存在')
  expect(fetch).not.toHaveBeenCalled()
  await click('取消')
  expect(state().selection).toBeNull()
  expect(state().relinkThreadId).toBeNull()
})

test('重新关联保存失败保持线程可见，重选位置后可完成', async () => {
  const { state, fetch, body } = setup(undefined, (data) => {
    data.threads[0].anchorStatus = 'detached'
    data.threads[0].anchor = {
      ...data.threads[0].anchor,
      nodeKey: 'work_experience/2/description',
    }
  })

  async function selectReplacement() {
    const text = root.querySelector('p')!.firstChild!

    fireEvent.pointerDown(text.parentElement!)

    const range = document.createRange()

    range.setStart(text, 0)
    range.setEnd(text, 2)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(range)
    fireEvent.pointerUp(text.parentElement!)
    await click('关联到此处')
  }

  act(() => state().beginRelink('thread'))
  fetch.mockResolvedValueOnce(failure('unexpected'))
  await selectReplacement()

  await waitFor(() =>
    expect(state().relinkError).toBe('重新关联失败，请重新选择文字后再试'),
  )

  expect(state().activeThreadId).toBe('thread')
  await click('取消重新关联')
  await click('重新关联')
  await screen.findByText('正在重新关联评论')
  fetch.mockResolvedValueOnce(response({ thread }))
  await selectReplacement()
  await waitFor(() => expect(state().relinkThreadId).toBeNull())
  expect(state().activeThreadId).toBe('thread')
  expect(state().selection).toBeNull()

  expect(body(1)).toMatchObject({
    op: 'relink_anchor',
    anchor: { exactQuote: '开发', nodeKey: 'work' },
  })

  expect(
    state()
      .threads()
      .find((t) => t.id === 'thread')!.anchorStatus,
  ).toBe('anchored')
})

test('划词同时命中两条线程时可关闭浮层，Esc 逐层清除选区、浮层、详情和面板', async () => {
  const { state, onOpenChange } = setup(undefined, addOverlappingThread)

  const escape = () => fireEvent.keyDown(window, { key: 'Escape' })
  const select = () => act(() => state().setSelection(selection))
  const picker = () => screen.queryByRole('dialog', { name: '选择评论线程' })

  select()
  fireEvent.click(await screen.findByRole('button', { name: '评论' }))
  expect(picker()).not.toBeNull()
  await click('关闭')
  await waitFor(() => expect(picker()).toBeNull())
  select()
  fireEvent.click(await screen.findByRole('button', { name: '评论' }))
  escape()
  expect(state().selection).toBeNull()

  expect(picker()).not.toBeNull()
  escape()

  await waitFor(() => expect(picker()).toBeNull())

  const hits = await screen.findAllByRole('button', { name: '查看此处评论' })

  fireEvent.click(hits[0])
  expect(picker()?.contains(document.activeElement)).toBe(true)
  escape()
  await waitFor(() => expect(document.activeElement).toBe(hits[0]))

  fireEvent.click(hits[0])

  fireEvent.click(
    within(picker()!).getAllByRole('button', { name: /请补充背景/ })[0],
  )

  expect(state().activeThreadId).toBeTruthy()
  escape()
  expect(state().activeThreadId).toBeNull()
  escape()
  expect(onOpenChange).toHaveBeenLastCalledWith(false)
})

test('窄屏适宽时轻点高亮旁边可选评论，鼠标点击或选中文字时不抢操作', async () => {
  setup(undefined, addOverlappingThread)

  const hits = await screen.findAllByRole('button', { name: '查看此处评论' })

  for (const hit of hits)
    vi.spyOn(hit, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(20, 20, 40, 8),
    )

  const text = root.querySelector('p')!

  const tap = (pointerType: string, clientY = 36) =>
    fireEvent(
      text,
      new PointerEvent('click', {
        bubbles: true,
        pointerType,
        clientX: 40,
        clientY,
      }),
    )

  const picker = () => screen.queryByRole('dialog', { name: '选择评论线程' })

  tap('mouse')
  tap('touch', 65)
  expect(picker()).toBeNull()

  const range = document.createRange()

  range.selectNodeContents(text)
  window.getSelection()!.addRange(range)
  tap('touch')
  expect(picker()).toBeNull()
  window.getSelection()!.removeAllRanges()
  tap('touch')
  expect(picker()).not.toBeNull()
})

test('评论权限降为只读，列表和详情同步收回写入口', async () => {
  const { state } = setup(true)

  await screen.findByRole('button', { name: '解决评论' })
  act(() => state().setAccessState('read_only'))
  expect(screen.queryByRole('button', { name: '解决评论' })).toBeNull()

  act(() => state().setActiveThread('thread'))
  await screen.findByRole('button', { name: '返回评论列表' })

  for (const name of [
    '解决',
    '编辑',
    '删除评论',
    '删除评论线程',
    '回复 测试用户',
  ]) {
    expect(screen.queryByRole('button', { name })).toBeNull()
  }
})

vi.mock('@/modules/identity/store/account', () => ({
  accountIdentity: { getState: () => ({ userId: 'me' }), subscribe: vi.fn() },
}))
