// @vitest-environment jsdom
import { Editor } from '@tiptap/core'
import { StarterKit } from '@tiptap/starter-kit'
import { it, expect, afterEach, beforeEach, vi } from 'vitest'
import * as selection from '../selection'
import { sanitizeUrl } from '../url'
import { parseShortcutKeys } from '../shortcuts'
import { uploadWithProgress } from '@/modules/resume/adapters/supabase/rich-text-image'
import {
  handleImageUpload,
  MAX_FILE_SIZE,
} from '@/modules/resume/rich-text/image-upload'

const { getSession, getPublicUrl } = vi.hoisted(() => ({
  getSession: vi.fn(),
  getPublicUrl: vi.fn((path: string) => ({
    data: { publicUrl: 'https://example.invalid/' + path },
  })),
}))

vi.mock('@/lib/transport/supabase/client', () => ({
  default: {
    auth: { getSession },
    storage: { from: () => ({ getPublicUrl }) },
  },
}))

const file = new File(['data'], 'avatar.png')

class Request extends EventTarget {
  upload = new EventTarget()
  open = vi.fn()
  setRequestHeader = vi.fn()
  status = 201
  responseText = ''
  send = vi.fn()
  abort = vi.fn(() => this.dispatchEvent(new Event('abort')))
}

let xhr: Request

beforeEach(() => {
  vi.clearAllMocks()
  xhr = new Request()

  getSession.mockResolvedValue({
    data: { session: { user: { id: 'owner' }, access_token: 'mock' } },
  })

  vi.stubGlobal(
    'XMLHttpRequest',
    vi.fn(function () {
      return xhr
    }),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

it('上传进度预留完成阶段，仅成功后生成地址，并移除取消事件', async () => {
  const controller = new AbortController()
  const progress = vi.fn()
  const task = handleImageUpload(file, progress, controller.signal)

  await vi.waitFor(() => expect(xhr.send).toHaveBeenCalledWith(file), {
    interval: 1,
  })

  expect(xhr.setRequestHeader).toHaveBeenCalledWith(
    'Authorization',
    'Bearer mock',
  )

  xhr.upload.dispatchEvent(
    new ProgressEvent('progress', {
      loaded: 1,
      total: 2,
      lengthComputable: true,
    }),
  )

  xhr.upload.dispatchEvent(
    new ProgressEvent('progress', {
      loaded: 2,
      total: 2,
      lengthComputable: true,
    }),
  )

  expect(getPublicUrl).not.toHaveBeenCalled()
  xhr.dispatchEvent(new Event('load'))
  expect(await task).toMatch(/owner\/\d+-avatar\.png$/)

  expect(progress.mock.calls.map(([p]) => p.progress)).toEqual([
    5, 10, 55, 99, 100,
  ])

  controller.abort()
  expect(xhr.abort).not.toHaveBeenCalled()
})

it.each([
  ['load', '{"message":"拒绝"}', '拒绝'],
  ['load', 'bad', '状态码 500'],
  ['error', '', '网络错误'],
  ['cancel', '', '上传已取消'],
])('上传异常 %s %s 不返回公开地址', async (event, body, reason) => {
  xhr.status = 500
  xhr.responseText = body

  const controller = new AbortController()
  const task = handleImageUpload(file, undefined, controller.signal)

  await vi.waitFor(() => expect(xhr.send).toHaveBeenCalledOnce(), {
    interval: 1,
  })

  if (event === 'cancel') controller.abort()
  else xhr.dispatchEvent(new Event(event))

  await expect(task).rejects.toThrow(reason)
  expect(getPublicUrl).not.toHaveBeenCalled()
})

it('超出上限、会话失效和提前取消均不启动上传', async () => {
  await expect(
    handleImageUpload(new File([new ArrayBuffer(MAX_FILE_SIZE + 1)], 'large')),
  ).rejects.toThrow('超过')

  await expect(
    handleImageUpload(file, undefined, AbortSignal.abort()),
  ).rejects.toMatchObject({ name: 'AbortError' })

  getSession.mockResolvedValueOnce({ data: { session: null } })
  await expect(handleImageUpload(file)).rejects.toThrow('登录')

  await expect(
    uploadWithProgress(file, 'path', vi.fn(), AbortSignal.abort()),
  ).rejects.toMatchObject({ name: 'AbortError' })

  expect(xhr.send).not.toHaveBeenCalled()
})

it('确认上传者后会话失效，不能发出图片请求或返回公开地址', async () => {
  getSession
    .mockResolvedValueOnce({
      data: { session: { user: { id: 'owner' }, access_token: 'mock' } },
    })
    .mockResolvedValueOnce({ data: { session: null } })

  const progress = vi.fn()

  await expect(handleImageUpload(file, progress)).rejects.toThrow(
    '请登录后上传图片',
  )

  expect(progress).toHaveBeenLastCalledWith({ progress: 10 })
  expect(xhr.send).not.toHaveBeenCalled()
  expect(getPublicUrl).not.toHaveBeenCalled()
})

it('节点查找按对象和位置回退，末尾横线后新建可编辑段落', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})

  const log = vi.spyOn(console, 'error').mockImplementation(() => {})

  const editor = new Editor({
    extensions: [StarterKit.configure({ trailingNode: false })],
    content: '<p>第一段</p><hr>',
  })

  try {
    const doc = editor.state.doc
    const pos = doc.firstChild!.nodeSize

    expect(
      selection.isExtensionAvailable(editor, ['not-found', 'paragraph']),
    ).toBe(true)

    expect(selection.isExtensionAvailable(editor, 'not-found')).toBe(false)

    expect(
      selection.findNodePosition({ editor, node: doc.lastChild }),
    ).toMatchObject({ pos })

    expect(
      selection.findNodePosition({ editor, node: doc, nodePos: 0 })?.node,
    ).toBe(doc.firstChild)

    expect(
      selection.findNodePosition({ editor, nodePos: doc.content.size }),
    ).toBeNull()

    expect(selection.findNodePosition({ editor, nodePos: 1000 })).toBeNull()
    expect(selection.findNodePosition({ editor, nodePos: 1.5 })).toBeNull()
    expect(selection.findNodePosition({ editor })).toBeNull()
    expect(log).not.toHaveBeenCalled()
    expect(selection.focusNextNode(editor)).toBe(true)
    editor.commands.setNodeSelection(pos)
    expect(selection.isNodeTypeSelected(editor, ['horizontalRule'])).toBe(true)
    expect(selection.focusNextNode(editor)).toBe(true)
    expect(editor.state.doc.lastChild?.type.name).toBe('paragraph')
    expect(editor.state.selection.empty).toBe(true)
  } finally {
    editor.destroy()
  }
})

it('链接限制协议同时解析相对地址，快捷键按系统显示', () => {
  const origin = 'https://example.invalid/a/'

  expect(sanitizeUrl('b', origin)).toBe(origin + 'b')
  expect(sanitizeUrl('javascript:noop', origin)).toBe('#')

  expect(sanitizeUrl('custom:cv', origin, ['note', { scheme: 'custom' }])).toBe(
    'custom:cv',
  )

  expect(sanitizeUrl('x', 'bad url')).toBe('#')
  vi.stubGlobal('navigator', { platform: 'MacIntel' })

  expect(parseShortcutKeys({ shortcutKeys: 'mod + shift + k' })).toEqual([
    '⌘',
    '⇧',
    'K',
  ])

  vi.stubGlobal('navigator', { platform: 'Linux' })

  expect(parseShortcutKeys({ shortcutKeys: 'ctrl-k', delimiter: '-' })).toEqual(
    ['Ctrl', 'K'],
  )

  expect(parseShortcutKeys({ shortcutKeys: undefined })).toEqual([])
})

it('编辑器没有段落节点时不插入不受支持的内容，空上传不启动鉴权', async () => {
  const editor = new Editor({
    extensions: [
      StarterKit.configure({
        paragraph: false,
        trailingNode: false,
        listItem: false,
        orderedList: false,
        bulletList: false,
      }),
    ],
    content: '<hr>',
  })

  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})

  try {
    editor.commands.setNodeSelection(0)
    expect(selection.focusNextNode(editor)).toBe(false)

    expect(warning).toHaveBeenCalledWith(
      'No paragraph node type found in schema.',
    )

    await expect(
      handleImageUpload(undefined as unknown as File),
    ).rejects.toThrow('请选择图片')

    expect(getSession).not.toHaveBeenCalled()
  } finally {
    editor.destroy()
    warning.mockRestore()
  }
})
