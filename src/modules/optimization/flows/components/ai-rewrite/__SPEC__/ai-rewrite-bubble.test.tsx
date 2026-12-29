// @vitest-environment jsdom
import { Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AiRewriteBubble } from '../ai-rewrite-bubble'
import { RewriteBubbleMenu } from '../components/bubble-menu'
import { parseRewriteResponse } from '../utils/parse-rewrite-response'
import { readRewriteSelection } from '../utils/read-rewrite-selection'
import { createSelectionVirtualElement } from '../utils/create-selection-virtual-element'

const { request, plugin, success } = vi.hoisted(() => ({
  request: vi.fn(),
  plugin: vi.fn(),
  success: vi.fn(),
}))

vi.mock('sonner', () => ({ toast: { success } }))

vi.mock('@/modules/model/flows/structured', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@/modules/model/flows/structured')
  >()),
  runBulletRewrite: request,
}))

vi.mock('@tiptap/extension-bubble-menu', () => ({ BubbleMenuPlugin: plugin }))

const selection = '完成跨端编辑器与列表开发'

const context = {
  sectionKey: 'project_experience',
  fieldLabel: '项目描述',
} as const

const first = {
  title: '精简',
  html: '<strong>开发编辑器</strong>',
  notes: '主语省略',
}

const second = { title: '详细', html: '完成编辑器与列表的跨端适配' }
const content = JSON.stringify({ candidates: [first, second] })
const editors: Editor[] = []

function createEditor() {
  const editor = new Editor({
    extensions: [StarterKit],
    content: '<p><strong>' + selection + '</strong>。后文</p>',
  })

  editors.push(editor)
  editor.commands.setTextSelection({ from: 1, to: 1 + selection.length })

  return editor
}

afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy()
  vi.clearAllMocks()
})

function show() {
  const editor = createEditor()

  vi.spyOn(editor, 'registerPlugin').mockImplementation(() => editor.state)

  const remove = vi
    .spyOn(editor, 'unregisterPlugin')
    .mockImplementation(() => editor.state)

  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: HTMLElement) {
      return new DOMRect(
        0,
        0,
        this.classList.contains('ai-rewrite-bubble-measure-content')
          ? 300
          : 500,
        200,
      )
    },
  )

  const { unmount } = render(
    <AiRewriteBubble editor={editor} fieldContext={context} />,
  )

  const config = plugin.mock.calls[0][0]

  config.appendTo().append(config.element)
  act(() => config.options.onShow())

  const getButton = (name: string) =>
    within(config.element as HTMLElement).getByRole('button', { name })

  return { editor, remove, unmount, getButton, config }
}

it('先校验 JD，再生成候选，应用时只替换保存的选区', async () => {
  const { getButton, editor, unmount, remove } = show()

  fireEvent.click(getButton('JD 靠拢'))

  const field = screen.getByRole('textbox')
  const retry = screen.getByRole('button', { name: '重新生成' })

  fireEvent.change(field, { target: { value: '  太短   ' } })
  expect(field).toHaveAttribute('aria-invalid', 'true')
  expect(retry).toBeDisabled()
  expect(request).not.toHaveBeenCalled()

  const jdDraft = '负责产品前端的开发与跨端适配'

  fireEvent.change(field, { target: { value: jdDraft } })
  request.mockResolvedValueOnce({ content })
  fireEvent.click(retry)
  expect(retry).toBeDisabled()
  expect(screen.getByRole('status', { name: '' })).toHaveTextContent('正在生成')

  const apply = await screen.findByRole('button', { name: '应用 精简' })

  expect(request).toHaveBeenCalledExactlyOnceWith(
    {
      selectionText: selection,
      selectionHtml: '<strong>' + selection + '</strong>',
      action: 'align_jd',
      fieldContext: context,
      jdDraft,
    },
    undefined,
    expect.anything(),
  )

  expect(editor.getText()).toBe(selection + '。后文')
  editor.commands.setTextSelection(1)
  fireEvent.click(apply)
  expect(editor.getHTML()).toBe('<p><strong>开发编辑器</strong>。后文</p>')
  expect(success).toHaveBeenCalledOnce()
  unmount()
  expect(remove).toHaveBeenCalledWith('aiRewriteBubbleMenu')
  expect(document.querySelector('.ai-rewrite-bubble-measure')).toBeNull()
})

it('主指针按下与点击只请求一次，未登录时保留选区供重试，关闭中止在途请求', async () => {
  const { getButton, editor } = show()

  request.mockRejectedValueOnce(new Error('用户未登录'))

  const button = getButton('润色')

  fireEvent.pointerDown(button, { button: 0, isPrimary: true })
  fireEvent.click(button, { detail: 1 })

  expect(await screen.findByRole('alert')).toHaveTextContent(
    '请先登录后再使用 AI 改写',
  )

  expect(request).toHaveBeenCalledOnce()

  let resolve!: (value: { content: string }) => void

  request.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done
      }),
  )

  fireEvent.click(screen.getByRole('button', { name: '重新生成' }))

  const signal = request.mock.calls[1][2].abortController.signal

  expect(signal.aborted).toBe(false)
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
  await act(async () => resolve({ content }))
  expect(signal.aborted).toBe(true)
  expect(editor.getText()).toBe(selection + '。后文')
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('选区裁剪到容器内，滚出视口后隐藏；只在可见且焦点仍在编辑器时重新定位', () => {
  const { config, editor } = show()

  expect(config.shouldShow({ editor, from: 1, to: 4 })).toBe(false)
  expect(config.shouldShow({ editor, from: 1, to: 12 })).toBe(true)

  const range = document.createRange()

  const rects = [
    new DOMRect(-10, -5, 50, 20),
    new DOMRect(10, 15, 30, 20),
    new DOMRect(80, 205, 20, 20),
  ]

  Object.assign(range, { getClientRects: () => rects })
  vi.spyOn(document, 'createRange').mockReturnValue(range)

  const reference = config.getReferencedVirtualElement()

  expect(reference.getClientRects()).toHaveLength(2)

  expect(reference.getBoundingClientRect()).toMatchObject({
    left: 0,
    top: 0,
    width: 40,
    height: 35,
  })

  rects.length = 0
  expect(config.getReferencedVirtualElement()).toBeNull()
  expect(config.element.style.visibility).toBe('hidden')

  const floating = document.createElement('div')

  config.options.size.apply({ availableWidth: -2, elements: { floating } })
  expect(floating.style.maxWidth).toBe('0px')

  const dispatch = vi
    .spyOn(editor.view, 'dispatch')
    .mockImplementation(() => {})

  editor.isFocused = true
  vi.useFakeTimers()

  try {
    fireEvent.scroll(window)
    act(() => vi.advanceTimersToNextFrame())
    expect(dispatch).toHaveBeenCalledOnce()
    act(() => config.options.onHide())
    fireEvent.scroll(window)
    act(() => vi.advanceTimersToNextFrame())
    expect(dispatch).toHaveBeenCalledOnce()
  } finally {
    vi.useRealTimers()
  }
})

it('选区为空或长度不足时跳过改写', () => {
  const editor = createEditor()

  editor.commands.setTextSelection({ from: 1, to: 4 })
  expect(readRewriteSelection(editor)).toBeNull()
  editor.commands.setTextSelection(1)
  expect(createSelectionVirtualElement(editor, editor.view.dom)).toBeNull()
  expect(readRewriteSelection(editor)).toBeNull()
})

it('窄屏菜单选择后传出对应动作并收起', async () => {
  const onAction = vi.fn()

  render(<RewriteBubbleMenu mode='compact' onAction={onAction} />)
  fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter' })
  fireEvent.click(await screen.findByRole('menuitem', { name: /量化/ }))
  expect(onAction).toHaveBeenCalledExactlyOnceWith('quantify')
  expect(screen.queryByRole('menu')).toBeNull()
})

it.each([
  [[], /未返回任何/],
  [[{ html: '  ' }], /全部为空/],
  [[first], /少于 2/],
] as const)('拒绝缺少有效候选的响应 %j', (candidates, reason) => {
  expect(() =>
    parseRewriteResponse(JSON.stringify({ candidates }), 'polish'),
  ).toThrow(reason)
})

it('最多展示三个非空候选，重名加序号并限制说明长度', () => {
  const candidates = [
    first,
    { ...first, notes: 'a'.repeat(220) },
    { html: ' b ' },
    second,
  ]

  const parsed = parseRewriteResponse(JSON.stringify({ candidates }), 'polish')

  expect(parsed.map((entry) => entry.title)).toEqual([
    '精简',
    '精简 #2',
    '润色候选 #3',
  ])

  expect(parsed[1].notes).toHaveLength(200)
  expect(parsed[2].html).toBe('b')
  expect(new Set(parsed.map((entry) => entry.id)).size).toBe(3)
})
