// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import TextAlign from '@tiptap/extension-text-align'
import Highlight from '@tiptap/extension-highlight'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HeadingButton, canToggle, isHeadingActive } from '../heading-button'
import { HeadingDropdownMenu } from '../heading-dropdown-menu'
import { ListDropdownMenu } from '../list-dropdown-menu'
import { ListButton, canToggleList } from '../list-button'
import { BlockquoteButton, canToggleBlockquote } from '../blockquote-button'
import { CodeBlockButton, canToggle as canCode } from '../code-block-button'
import { UndoRedoButton } from '../undo-redo-button'
import { TextAlignButton } from '../text-align-button'
import { ColorHighlightPopover } from '../color-highlight-popover'
import { ColorHighlightButton } from '../color-highlight-button'
import { LinkPopover } from '../link-popover'

let editor: Editor
const button = (name: string) => screen.getByRole('button', { name })
const click = (name: string) => fireEvent.click(button(name))

beforeEach(() => {
  editor = new Editor({
    extensions: [
      StarterKit,
      TaskItem,
      TaskList,
      TextAlign.configure({ types: ['paragraph', 'heading'] }),
      Highlight.configure({ multicolor: true }),
    ],
    content: '<p>项目开发</p><p>另一段</p>',
  })

  editor.commands.setTextSelection({ from: 1, to: 5 })
})

afterEach(() => editor.destroy())

it.each([
  ['引用', 'blockquote'],
  ['代码块', 'codeBlock'],
  ['2 级标题', 'heading'],
])('切换%s仅改变选中段落，第二次点击恢复正文', (label, type) => {
  const changed = vi.fn()
  const props = { editor, onToggled: changed, hideWhenUnavailable: true }

  render(
    <>
      <HeadingButton level={2} {...props} />
      <CodeBlockButton {...props} />
      <BlockquoteButton {...props} />
    </>,
  )

  expect(canToggle(editor, 2, false)).toBe(true)
  expect(canCode(editor, false)).toBe(true)
  expect(canToggleBlockquote(editor, false)).toBe(true)
  click(label)

  expect(editor.getJSON().content?.map((node) => node.type)).toEqual([
    type,
    'paragraph',
  ])

  expect(editor.state.doc.textContent).toBe('项目开发另一段')

  if (type === 'heading') expect(isHeadingActive(editor, [2, 3])).toBe(true)

  expect(button(label)).toHaveAttribute('aria-pressed', 'true')
  click(label)
  expect(editor.getHTML()).toBe('<p>项目开发</p><p>另一段</p>')
  expect(changed).toHaveBeenCalledTimes(2)
})

it.each([
  ['bulletList', '无序列表'],
  ['orderedList', '有序列表'],
  ['taskList', '任务列表'],
] as const)('将当前段落转换为%s，保持下一段原样', (type, label) => {
  const onToggled = vi.fn()

  render(
    <ListButton
      editor={editor}
      type={type}
      onToggled={onToggled}
      hideWhenUnavailable
    />,
  )

  expect(canToggleList(editor, type, false)).toBe(true)
  click(label)

  expect(editor.getJSON().content?.map((node) => node.type)).toEqual([
    type,
    'paragraph',
  ])

  expect(button(label)).toHaveAttribute('aria-pressed', 'true')
  expect(onToggled).toHaveBeenCalledOnce()

  if (type !== 'taskList') {
    click(label)
    expect(editor.getHTML()).toBe('<p>项目开发</p><p>另一段</p>')
  }
})

it('段落居中后可撤销、重做，历史状态反映到按钮可用性', () => {
  const onExecuted = vi.fn()
  const onAligned = vi.fn()

  render(
    <>
      <TextAlignButton
        editor={editor}
        align='center'
        onAligned={onAligned}
        hideWhenUnavailable
      />
      <UndoRedoButton editor={editor} action='undo' onExecuted={onExecuted} />
      <UndoRedoButton editor={editor} action='redo' onExecuted={onExecuted} />
    </>,
  )

  expect(button('撤销')).toBeDisabled()
  click('居中对齐')
  expect(editor.getAttributes('paragraph').textAlign).toBe('center')
  expect(onAligned).toHaveBeenCalledOnce()
  click('撤销')
  expect(editor.getAttributes('paragraph').textAlign).toBeNull()
  click('重做')
  expect(editor.getAttributes('paragraph').textAlign).toBe('center')
  expect(onExecuted).toHaveBeenCalledTimes(2)
})

it('标题和列表菜单限定选项，通过菜单修改所选段落', async () => {
  render(
    <>
      <HeadingDropdownMenu
        editor={editor}
        levels={[2, 3]}
        hideWhenUnavailable
      />
      <ListDropdownMenu editor={editor} types={['bulletList']} />
    </>,
  )

  fireEvent.keyDown(button('设置标题级别'), { key: 'Enter' })
  fireEvent.click(await screen.findByText('3 级标题'))
  expect(editor.getAttributes('heading').level).toBe(3)
  fireEvent.keyDown(button('设置列表格式'), { key: 'Enter' })
  fireEvent.click(await screen.findByText('无序列表'))
  expect(editor.isActive('bulletList')).toBe(true)
})

it('高亮可以直接指定颜色，也可通过键盘选择颜色并清除', async () => {
  const applied = vi.fn()

  render(
    <>
      <ColorHighlightButton
        editor={editor}
        text='标注'
        highlightColor='#fff000'
        onApplied={applied}
      />
      <ColorHighlightPopover editor={editor} />
    </>,
  )

  click('标注')

  await waitFor(() =>
    expect(applied).toHaveBeenCalledWith({ color: '#fff000', label: '标注' }),
  )

  expect(editor.isActive('highlight')).toBe(true)
  click('文字高亮')

  const green = await screen.findByRole('button', { name: '绿色高亮' })

  fireEvent.keyDown(green, { key: 'Home' })
  fireEvent.keyDown(green, { key: 'Enter' })

  await waitFor(() =>
    expect(editor.getAttributes('highlight').color).toContain('green'),
  )

  fireEvent.click(screen.getByRole('menuitem', { name: '清除高亮' }))
  expect(editor.isActive('highlight')).toBe(false)
})

it('通过 Enter 应用链接，重新选中后可打开及移除并保留文字', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null)
  const onSetLink = vi.fn()
  const href = 'https://example.invalid/page'

  render(
    <LinkPopover
      editor={editor}
      onSetLink={onSetLink}
      autoOpenOnLinkActive={false}
      hideWhenUnavailable
    />,
  )

  click('链接')

  const input = await screen.findByLabelText('链接地址')

  expect(button('应用链接')).toBeDisabled()
  fireEvent.change(input, { target: { value: href } })
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(editor.getHTML()).toContain('href="' + href + '"')
  expect(onSetLink).toHaveBeenCalledOnce()

  act(() => {
    editor.commands.setTextSelection(3)
  })

  click('链接')
  expect(await screen.findByLabelText('链接地址')).toHaveValue(href)
  click('打开链接')

  expect(open).toHaveBeenCalledExactlyOnceWith(
    href,
    '_blank',
    'noopener,noreferrer',
  )

  click('移除链接')
  expect(editor.getHTML()).toBe('<p>项目开发</p><p>另一段</p>')
})
