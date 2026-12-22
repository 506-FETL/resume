// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import { Editor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import { afterEach, expect, it, vi } from 'vitest'
import { ImageUploadButton } from '@/components/rich-text/ui/image-upload-button'
import { ImageUploadNode } from '../../../../../flows/editor/rich-text/image-upload-node-extension'
import { useFileUpload } from '../use-file-upload'

const file = new File(['file'], '头像.原图.png', { type: 'image/png' })
const other = new File(['pic'], '图片.jpg', { type: 'image/jpeg' })
const options = { limit: 2, maxSize: 1024 * 1024, accept: 'image/*' }
let editor: Editor | undefined

afterEach(() => {
  editor?.destroy()
  editor = undefined
  vi.unstubAllGlobals()
})

function mount(upload: () => Promise<string>) {
  const onError = vi.fn()
  const onInserted = vi.fn()

  editor = new Editor({
    extensions: [
      StarterKit,
      Image,
      ImageUploadNode.configure({ ...options, upload, onError }),
    ],
  })

  const { container } = render(
    <>
      <EditorContent editor={editor} />
      <ImageUploadButton
        editor={editor}
        onInserted={onInserted}
        hideWhenUnavailable
      />
    </>,
  )

  fireEvent.click(screen.getByRole('button', { name: '插入图片' }))
  expect(onInserted).toHaveBeenCalledOnce()
  expect(editor.getHTML()).toContain('data-type="image-upload"')

  const input = container.querySelector<HTMLInputElement>('input[type=file]')!

  return { input, onError, instance: editor }
}

it('选中上传节点按 Enter 打开文件选择，成功后用带文件名的图片替换占位', async () => {
  const { instance, input, onError } = mount(async () => 'blob:image')
  const click = vi.spyOn(input, 'click').mockImplementation(() => {})

  act(() => {
    instance.commands.setNodeSelection(0)
  })

  fireEvent.keyDown(instance.view.dom, { key: 'Enter' })
  expect(click).toHaveBeenCalledOnce()
  fireEvent.change(input, { target: { files: [] } })
  expect(onError).toHaveBeenCalledWith(new Error('请选择图片'))
  fireEvent.change(input, { target: { files: [file] } })
  await waitFor(() => expect(instance.getHTML()).toContain('src="blob:image"'))
  expect(instance.getHTML()).toContain('alt="头像.原图"')
  expect(instance.getHTML()).not.toContain('image-upload')
})

it('拖放图片后显示单项进度，支持逐项移除和清空', () => {
  const { input } = mount(() => new Promise(() => {}))

  const area = screen
    .getByText('点击上传')
    .closest('.tiptap-image-upload-drag-area')!

  fireEvent.dragEnter(area)
  fireEvent.dragOver(area)
  expect(area).toHaveClass('drag-over')
  fireEvent.dragLeave(area)
  expect(area).not.toHaveClass('drag-over')
  fireEvent.drop(area, { dataTransfer: { files: [file, other] } })
  expect(screen.getAllByText('0%')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: '移除' + file.name }))
  expect(screen.queryByText(file.name)).toBeNull()
  expect(screen.getByText(other.name)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: '移除' + other.name }))
  fireEvent.change(input, { target: { files: [file, other] } })
  fireEvent.click(screen.getByRole('button', { name: '清空列表' }))
  expect(screen.getByText('点击上传')).toBeInTheDocument()
})

it('超限阻止上传，部分失败仅返回成功地址，清空时释放已完成的预览', async () => {
  const onError = vi.fn()
  const upload = vi.fn(async (f: File) => (f === file ? 'blob:success' : ''))
  const revoke = vi.fn()

  vi.stubGlobal(
    'URL',
    class extends URL {
      static revokeObjectURL = revoke
    },
  )

  const { result } = renderHook(() =>
    useFileUpload({ ...options, upload, onError }),
  )

  await result.current.uploadFiles([])
  await result.current.uploadFiles([file, other, file])

  await result.current.uploadFiles([
    new File([new Uint8Array(options.maxSize + 1)], 'large.jpg'),
  ])

  expect(upload).not.toHaveBeenCalled()

  expect(onError.mock.calls.map(([err]) => err.message)).toEqual([
    '请选择图片',
    '每次最多上传 2 张图片',
    '每张图片不能超过 1 MB',
  ])

  await act(async () => {
    expect(await result.current.uploadFiles([file, other])).toEqual([
      'blob:success',
    ])
  })

  expect(result.current.fileItems.map((item) => item.status)).toEqual([
    'success',
    'error',
  ])

  expect(onError).toHaveBeenLastCalledWith(
    new Error('未能获取图片地址，请重新上传'),
  )

  act(() => result.current.clearAllFiles())
  expect(revoke).toHaveBeenCalledWith('blob:success')
  expect(result.current.fileItems).toEqual([])
})

it('移除进行中的文件后停止上传并忽略迟到地址', async () => {
  let done!: (value: string) => void
  const onSuccess = vi.fn()

  const { result } = renderHook(() =>
    useFileUpload({
      ...options,
      onSuccess,
      upload: (_, progress) => {
        progress({ progress: 42 })

        return new Promise((resolve) => {
          done = resolve
        })
      },
    }),
  )

  let completion!: Promise<string[]>

  act(() => {
    completion = result.current.uploadFiles([file])
  })

  const item = result.current.fileItems[0]

  expect(item.progress).toBe(42)
  act(() => result.current.removeFileItem(item.id))
  expect(item.abortController?.signal.aborted).toBe(true)
  done('blob:late')
  expect(await completion).toEqual([])
  expect(onSuccess).not.toHaveBeenCalled()
})
