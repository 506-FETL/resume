// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { afterEach, expect, it, vi } from 'vitest'
import { buildEditorExtensions } from '@/modules/collaboration/adapters/richtext/binding/collab-extensions'
import { Toolbar } from '@/components/rich-text/ui-primitive/toolbar'
import { BlockquoteButton } from '../blockquote-button'
import { CodeBlockButton } from '../code-block-button'
import { ColorHighlightButton } from '../color-highlight-button'
import { HeadingButton } from '../heading-button'
import { ImageUploadButton } from '../image-upload-button'
import { ListButton } from '../list-button'
import { MarkButton } from '../mark-button'
import { TextAlignButton } from '../text-align-button'
import { UndoRedoButton } from '../undo-redo-button'
import { ListDropdownMenu } from '../list-dropdown-menu'
import { HeadingDropdownMenu } from '../heading-dropdown-menu'
import { LinkPopover } from '../link-popover'

let editor: Editor

afterEach(() => {
  cleanup()
  editor?.destroy()
  vi.restoreAllMocks()
})

function Controls({
  hideWhenUnavailable = false,
}: {
  hideWhenUnavailable?: boolean
}) {
  const props = { editor, hideWhenUnavailable, showShortcut: true }

  return (
    <Toolbar>
      <BlockquoteButton {...props} />
      <CodeBlockButton {...props} />
      <HeadingButton {...props} level={1} />
      <ImageUploadButton {...props} />
      <ListButton {...props} type='bulletList' />
      <MarkButton {...props} type='bold' />
      <ColorHighlightButton {...props} text='黄色' highlightColor='#ffff00' />
      <TextAlignButton {...props} align='left' />
      <UndoRedoButton {...props} action='undo' />
    </Toolbar>
  )
}

const button = (name: string) => screen.getByRole('button', { name })

it('格式控件提供各自快捷键，鼠标操作加粗后可以撤销', () => {
  editor = new Editor({
    extensions: buildEditorExtensions(),
    content: '<p>事实</p>',
  })

  editor.commands.selectAll()

  const { container } = render(<Controls />)
  const shortcuts = container.querySelectorAll('.tiptap-badge')

  expect(shortcuts).toHaveLength(9)

  for (const shortcut of shortcuts)
    expect(shortcut.textContent?.trim()).toBeTruthy()
  fireEvent.click(button('加粗'))
  expect(editor.getHTML()).toContain('<strong>事实</strong>')
  fireEvent.click(button('撤销'))
  expect(editor.getHTML()).toBe('<p>事实</p>')
})

it('只读状态不展示会写入文档的控件', () => {
  editor = new Editor({ extensions: buildEditorExtensions(), editable: false })
  render(<Controls hideWhenUnavailable />)
  expect(screen.queryAllByRole('button')).toHaveLength(0)
})

it('未注册标题、列表或文本样式时隐藏相应菜单', () => {
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})

  editor = new Editor({
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        codeBlock: false,
        bulletList: false,
        orderedList: false,
        bold: false,
      }),
    ],
  })

  render(
    <>
      <Controls hideWhenUnavailable />
      <ListDropdownMenu
        editor={editor}
        hideWhenUnavailable
        types={['bulletList']}
      />
      <HeadingDropdownMenu
        editor={editor}
        hideWhenUnavailable
        levels={[1, 2]}
      />
    </>,
  )

  expect(screen.queryAllByRole('button')).toHaveLength(0)
  expect(warning).toHaveBeenCalledWith(expect.stringContaining('[imageUpload]'))
  expect(warning).toHaveBeenCalledWith(expect.stringContaining('[textAlign]'))

  for (const [message] of warning.mock.calls) {
    expect(message).toMatch(
      /None of the extensions \[(?:imageUpload|textAlign)\]/,
    )
  }
})

it('空选区插入链接时保留可见地址，插入后可再打开链接', async () => {
  editor = new Editor({
    extensions: buildEditorExtensions(),
    content: '<p>项目</p>',
  })

  editor.commands.setTextSelection(3)
  render(<LinkPopover editor={editor} />)
  fireEvent.click(button('链接'))

  const input = await screen.findByLabelText('链接地址')
  const url = 'https://example.test/demo'

  fireEvent.change(input, { target: { value: url } })
  fireEvent.keyDown(input, { key: 'Enter' })
  await waitFor(() => expect(editor.getText()).toBe('项目' + url))
  expect(editor.getHTML()).toContain('href="' + url + '"')
})

it('编辑器保留上一次高亮时，切换颜色更新待输入样式', async () => {
  editor = new Editor({
    extensions: buildEditorExtensions(),
    content: '<p>示例</p>',
  })

  editor.commands.setTextSelection(3)
  editor.commands.setHighlight({ color: '#00ff00' })

  const applied = vi.fn()

  render(
    <ColorHighlightButton
      editor={editor}
      hideWhenUnavailable
      text='蓝色'
      highlightColor='#0000ff'
      onApplied={applied}
    />,
  )

  fireEvent.click(button('蓝色'))
  await waitFor(() => expect(applied).toHaveBeenCalledOnce())

  act(() => {
    editor.commands.insertContent('新增')
  })

  expect(editor.getHTML()).toContain('#0000ff')
  expect(editor.getHTML()).not.toContain('#00ff00')
})
