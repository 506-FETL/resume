// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Doc } from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import type { Editor } from '@tiptap/react'
import { SimpleEditor } from '../simple-editor'

const mobile = vi.hoisted(() => vi.fn(() => false))

vi.mock('@/hooks/viewport/use-mobile', () => ({ useIsMobile: mobile }))

vi.mock('@/flows/experience/library/editor-archive', () => ({
  EditorArchive: () => null,
}))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  mobile.mockReturnValue(false)
})

async function activeEditor() {
  const node = (await screen.findByLabelText('正文编辑区')) as HTMLElement & {
    editor: Editor
  }

  await waitFor(() => expect(node.editor).toBeDefined())

  return node.editor
}

it('外部更新正文不会触发回写，用户编辑立即发给最新回调', async () => {
  const first = vi.fn(),
    second = vi.fn()

  const { rerender } = render(
    <SimpleEditor content='<p>初始</p>' onChange={first} />,
  )

  const editor = await activeEditor()

  expect(editor.getText()).toBe('初始')
  rerender(<SimpleEditor content='<p>外部同步</p>' onChange={second} />)
  expect(editor.getText()).toBe('外部同步')
  expect(second).not.toHaveBeenCalled()

  act(() => {
    editor.commands.setContent('<p>手动输入</p>')
  })

  expect(second).toHaveBeenCalledExactlyOnceWith(editor)
  rerender(<SimpleEditor content={editor.getHTML()} onChange={second} />)
  expect(first).not.toHaveBeenCalled()
  expect(second).toHaveBeenCalledOnce()
})

it('协作模式不注入外部正文，身份变化即时同步，连续修改防抖且卸载提交最后一笔', async () => {
  const doc = new Doc()
  const awareness = new Awareness(doc)

  const collab = {
    fragment: doc.getXmlFragment('content'),
    provider: { awareness },
    user: { id: 'a', name: '林', color: '#aabbcc' },
  }

  const change = vi.fn()

  try {
    const { rerender, unmount } = render(
      <SimpleEditor
        collab={collab}
        content='<p>旧内容</p>'
        onChange={change}
      />,
    )

    const editor = await activeEditor()

    expect(editor.getText()).not.toContain('旧内容')

    const user = { ...collab.user, name: '林雨' }

    rerender(
      <SimpleEditor
        collab={{ ...collab, user }}
        content='<p>服务端同步</p>'
        onChange={change}
      />,
    )

    expect(awareness.getLocalState()?.user).toEqual(user)
    expect(editor.getText()).not.toContain('服务端同步')
    vi.useFakeTimers()
    change.mockClear()

    act(() => {
      editor.commands.setContent('<p>甲</p>')
      vi.advanceTimersByTime(200)
      editor.commands.setContent('<p>甲乙</p>')
      vi.advanceTimersByTime(299)
    })

    expect(change).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(1)
    })

    expect(change).toHaveBeenCalledExactlyOnceWith(editor)

    act(() => {
      editor.commands.setContent('<p>甲乙丙</p>')
    })

    unmount()
    expect(change).toHaveBeenCalledTimes(2)
  } finally {
    cleanup()
    awareness.destroy()
    doc.destroy()
  }
})

it('手机高亮与链接使用独立面板，回到桌面时恢复格式工具栏', async () => {
  mobile.mockReturnValue(true)

  const { rerender } = render(<SimpleEditor content='<p>条目</p>' />)
  const editor = await activeEditor()

  act(() => {
    editor.commands.setTextSelection({ from: 1, to: 3 })
  })

  const button = (name: string) => screen.getByRole('button', { name })

  fireEvent.click(button('文字高亮'))
  expect(button('绿色高亮')).toBeEnabled()
  fireEvent.click(button('返回格式工具栏'))
  fireEvent.click(button('链接'))
  expect(screen.getByLabelText('链接地址')).toBeInTheDocument()
  mobile.mockReturnValue(false)
  rerender(<SimpleEditor content='<p>条目</p>' />)
  expect(screen.queryByLabelText('链接地址')).toBeNull()
  expect(button('文字高亮')).toBeEnabled()
})
